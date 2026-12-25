// משיכת נתונים מכל המקורות, שמירה במטמון, ובניית "תצוגה מקדימה" לפני משחק
//  • יורוליג – ה-API הרשמי של היורוליג
//  • ליגת העל, גביע ווינר וסופרקאפ – אתר מנהלת ליגת העל
//  • פציעות – עדכוני המועדון באתר הרשמי של מכבי + עדכונים ידניים מעמוד הניהול
import { autoSeasonYear, config, seasonCode, setActiveSeasonYear } from './config.js';
import { load, save } from './store.js';
import * as el from './euroleague.js';
import * as il from './israel.js';
import { fetchDepartures, fetchInjuryNews, fetchSignings } from './injuries.js';
import { clubGames, refreshClubGames } from './clubsite.js';
import { warmImages } from './images.js';
import { refreshPlayoffs } from './playoffs.js';
import { logEvent, logOnChange } from './events.js';
import { fetchGameBox, findLiveId } from './live-il.js';
import { hasHebrew, playerHe, registerHebrew, teamHe } from './hebrew.js';
import { absences, hotPlayers, topPerformer } from './stats.js';

const TEAM = config.teamCode;

export const state = () =>
  load('state', { season: seasonCode(), games: [], roster: [], coach: '', standings: [], updatedAt: null });
export const ilState = () => load('il', { teamId: null, games: [], roster: [], players: [], teamAvg: null, table: [], updatedAt: null });
export const boxscores = () => load('boxscores', {}); // key: `${season}_${code}`
export const previews = () => load('previews', {});
export const injuries = () => load('injuries', []); // ידני
export const injuryNews = () => load('injuryNews', []); // אוטומטי מהאתר של מכבי

const bkey = (season, code) => `${season}_${code}`;

export const COMP_HE = { euroleague: 'יורוליג', league: 'ליגת העל', cup: 'גביע ווינר', statecup: 'גביע המדינה', supercup: 'סופרקאפ', other: 'משחק הכנה' };

async function ensureBoxscores(season, games) {
  const box = boxscores();
  let added = 0;
  for (const g of games) {
    if (g.status !== 'result') continue;
    const k = bkey(season, g.code);
    if (box[k]) continue;
    try {
      box[k] = await el.fetchBoxscore(season, g.code, g);
      added++;
    } catch (e) {
      console.warn('[data] boxscore failed', k, e.message);
    }
  }
  if (added) save('boxscores', box);
  return added;
}

export function boxByCode(season) {
  const box = boxscores();
  const out = {};
  const prefix = `${season}_`;
  for (const [k, v] of Object.entries(box)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

// ---------- רענון ----------
export async function refreshEuroleague() {
  const season = seasonCode();
  const games = (await el.fetchTeamGames(season, TEAM)).sort((a, b) => a.date.localeCompare(b.date));
  if (!games.length && state().season === season && state().games.length) throw new Error('ה-API של היורוליג החזיר לוח משחקים ריק – שומרים את הנתונים הקודמים');
  const { players: fetchedRoster, coach } = await el.fetchRoster(season, TEAM);
  const roster = withoutDeparted(fetchedRoster);
  await ensureBoxscores(season, games);
  // הטבלה לפי המחזור הנוכחי בכל הליגה (כולל משחקים של קבוצות אחרות שכבר שוחקו), לא לפי המחזור של מכבי
  let standings = state().standings;
  let standingsRound = state().standingsRound || 0;
  try {
    const cur = await el.fetchCurrentStandings(season);
    if (cur) ({ teams: standings, round: standingsRound } = cur);
  } catch (e) {
    console.warn('[data] standings failed', e.message);
  }
  save('state', { season, games, roster, coach, standings, standingsRound, updatedAt: new Date().toISOString() });
}

// עדכון קל של הטבלאות בלבד (יורוליג + ליגת העל), כדי שמשחקים של קבוצות אחרות ייכנסו מהר.
// רץ כל שעתיים; העדכון המלא (לוח משחקים, סטטיסטיקה וכו') נשאר פעם ב-12 שעות ואחרי משחקי מכבי.
export async function refreshStandings() {
  const changes = [];
  const s = state();
  if (s.season) {
    const cur = await el.fetchCurrentStandings(s.season).catch(() => null);
    if (cur) {
      const sig = (t) => t.map((x) => `${x.code}:${x.won}-${x.lost}`).join(',');
      if (cur.round !== s.standingsRound || sig(cur.teams) !== sig(s.standings || [])) changes.push(`יורוליג (מחזור ${cur.round})`);
      save('state', { ...state(), standings: cur.teams, standingsRound: cur.round });
    }
  }
  const ilS = ilState();
  if (ilS.year) {
    const table = await il.fetchTable(ilS.year).catch(() => null);
    if (table?.length) {
      const sig = (t) => t.map((x) => `${x.teamId}:${x.won}-${x.lost}`).join(',');
      if (sig(table) !== sig(ilS.table || [])) changes.push('ליגת העל');
      save('il', { ...ilState(), table });
    }
  }
  if (changes.length) logEvent('standings', `הטבלה עודכנה: ${changes.join(', ')}`);
  return changes;
}

export async function refreshIsrael() {
  const prev = ilState();
  const year = il.ilYear();
  const teamId = (prev.year === year && prev.teamId) || (await il.findTeamId(year));
  if (!teamId) {
    // העונה החדשה בליגת העל עוד לא נפתחה באתר המנהלת – לא משאירים משחקים של העונה הקודמת
    if (prev.year !== year) save('il', { year, teamId: null, games: [], roster: [], players: [], teamAvg: null, table: [], updatedAt: new Date().toISOString() });
    console.log(`[data] ליגת העל: עונת ${year - 1}-${String(year).slice(2)} עוד לא פורסמה`);
    return;
  }
  const team = await il.fetchTeam(teamId, year);
  // הגנה: דף ריק/שבור מאתר המנהלת לא מוחק את הנתונים הקיימים
  if (!team.games.length && prev.year === year && prev.games?.length) throw new Error('אתר המנהלת החזיר לוח משחקים ריק – שומרים את הנתונים הקודמים');
  let table = prev.table;
  try {
    table = await il.fetchTable(year);
  } catch (e) {
    console.warn('[data] il table failed', e.message);
  }
  save('il', { year, teamId, ...team, table, updatedAt: new Date().toISOString() });
}

// סטטיסטיקה של משחקי ליגת העל (ומפעלי המנהלת) שהסתיימו, ממערכת הסטטיסטיקה של הליגה. נשמרת פעם אחת לכל משחק.
export const ilBoxscores = () => load('ilBoxscores', {});
async function refreshIlBoxscores() {
  const all = ilBoxscores();
  const ids = load('liveIds', {});
  let added = 0;
  for (const g of ilState().games || []) {
    if (g.status !== 'result' || all[g.id] || !g.url || added >= 40) continue;
    try {
      const liveId = ids[g.id] || (await findLiveId(g.url));
      if (!liveId) continue;
      const b = await fetchGameBox(liveId);
      if (!b?.finished || !b.home.players.length) continue;
      // הגנה: הבית/חוץ במערכת הסטטיסטיקה חייבים להתאים לתוצאה באתר המנהלת
      const same = b.homeScore === g.home.score && b.awayScore === g.away.score;
      const swapped = b.homeScore === g.away.score && b.awayScore === g.home.score;
      if (!same && !swapped) continue;
      all[g.id] = { liveId, home: same ? b.home : b.away, away: same ? b.away : b.home, fetchedAt: new Date().toISOString() };
      added++;
    } catch (e) {
      console.warn('[data] il boxscore failed', g.id, e.message);
    }
  }
  if (added) save('ilBoxscores', all);
}

// רשימת שחקנים אחידה: קוד יורוליג + כל השמות בעברית (מהמילון שלנו ומאתר המנהלת, מותאם לפי מספר חולצה)
export function unifiedRoster() {
  const s = state();
  const ilr = ilState().roster || [];
  return s.roster.map((p) => {
    const ilp = ilr.find((x) => Number(x.dorsal) === Number(p.dorsal));
    const names = [playerHe(p.name)];
    if (ilp && ilp.name !== names[0]) names.push(ilp.name);
    return { code: p.code, names, nameHe: names[0], headshot: p.headshot, ilPhoto: ilp?.photo || null };
  });
}

// שחקנים ששוחררו (מכתבות באתר מכבי). נשמרים לכל העונה, כדי שלא יחזרו לסגל כשה-API של היורוליג עוד לא עודכן.
// אם השחקן חתם מחדש אחרי הכתבה (תאריך תחילת חוזה מאוחר יותר) – הוא חוזר.
export const departures = () => load('departures', []);
export function withoutDeparted(players) {
  const dep = departures();
  return players.filter((p) => !dep.some((d) => d.playerCode === p.code && (!p.startDate || d.date.slice(0, 10) >= String(p.startDate).slice(0, 10))));
}

// החתמות שהמועדון הודיע עליהן ועוד לא מופיעות בסגל הרשמי (היורוליג מוסיפים שחקן רק כשהוא נרשם, לפעמים אחרי כמה ימים).
// החתמה יורדת מהרשימה כשהשחקן מופיע בסגל: לפי שם המשפחה, או שחקן שהחוזה שלו התחיל מיום ההודעה ואילך.
export function pendingSignings() {
  const roster = unifiedRoster();
  const elRoster = state().roster;
  return load('signings', []).filter((sg) => {
    const last = sg.name.split(' ').at(-1);
    if (roster.some((r) => r.names.some((n) => n.includes(last)))) return false;
    if (elRoster.some((p) => p.startDate && String(p.startDate).slice(0, 10) >= sg.date.slice(0, 10))) return false;
    return true;
  });
}

export async function refreshInjuries() {
  try {
    const news = await fetchInjuryNews(unifiedRoster());
    save('injuryNews', news);
  } catch (e) {
    console.warn('[data] injury news failed', e.message);
  }
  try {
    save('signings', await fetchSignings());
  } catch (e) {
    console.warn('[data] signings failed', e.message);
  }
  try {
    const found = await fetchDepartures(unifiedRoster());
    const all = departures();
    const added = found.filter((d) => !all.some((x) => x.playerCode === d.playerCode));
    if (added.length) {
      save('departures', [...all, ...added]);
      for (const d of added) logEvent('roster', `${d.names[0]} הוצא מהסגל: "${d.title}"`);
      save('state', { ...state(), roster: withoutDeparted(state().roster) });
    }
  } catch (e) {
    console.warn('[data] departures failed', e.message);
  }
}

// פציעות פעילות: ידניות + מהאתר של מכבי (פציעה מהאתר מתבטלת אם השחקן שיחק אחרי מועד הדיווח)
export function activeInjuries() {
  const s = state();
  const box = boxByCode(s.season);
  const lastPlayed = (code) => {
    let d = null;
    for (const g of s.games) {
      if (g.status !== 'result') continue;
      const side = box[g.code] && (box[g.code].home.code === TEAM ? box[g.code].home : box[g.code].away);
      if (side?.players.some((p) => p.code === code && p.sec > 0) && (!d || g.date > d)) d = g.date;
    }
    return d;
  };
  const manual = injuries().filter((i) => i.active !== false).map((i) => ({ ...i, source: 'manual' }));
  const auto = injuryNews()
    .filter((n) => !n.returned)
    .filter((n) => !manual.some((m) => m.playerCode === n.playerCode))
    .filter((n) => {
      const lp = lastPlayed(n.playerCode);
      return !lp || lp < n.date;
    })
    .map((n) => ({
      playerCode: n.playerCode,
      playerName: n.playerName,
      injury: n.injury,
      expectedReturn: n.duration,
      note: `לפי עדכון המועדון מ-${new Date(n.date).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}`,
      link: /^https:\/\/maccabi\.co\.il\//.test(n.link || '') ? n.link : null,
      updatedAt: n.date,
      source: 'club',
    }));
  return [...manual, ...auto];
}

// בוחר את העונה הפעילה: מאוגוסט מנסים את העונה החדשה, ואם עוד אין לה משחקים ביורוליג – העונה הקודמת
async function resolveSeason() {
  if (process.env.SEASON_YEAR) return Number(process.env.SEASON_YEAR);
  const y = autoSeasonYear();
  try {
    const games = await el.fetchTeamGames(seasonCode(y), TEAM);
    if (games.length) return y;
  } catch {}
  return y - 1;
}

export async function refreshClub() {
  const y = config.seasonYear;
  await refreshClubGames(`${y}-08-01`, `${y + 1}-07-31`);
}

// שחקנים שאין להם שם בעברית במילון מקבלים את השם מאתר המנהלת (התאמה לפי מספר חולצה)
function syncHebrewNames() {
  const ilr = ilState().roster || [];
  for (const p of state().roster) {
    if (hasHebrew(p.name)) continue;
    const ilp = ilr.find((x) => Number(x.dorsal) === Number(p.dorsal));
    if (ilp?.name) registerHebrew(p.name, ilp.name.replace(/^גבריאל /, ''));
  }
}

export async function fullRefresh(reason = 'manual') {
  const t0 = Date.now();
  const year = await resolveSeason();
  const prevSeason = state().updatedAt ? state().season : null;
  setActiveSeasonYear(year);
  console.log(`[data] עדכון מלא (${reason}) – עונת ${year}-${String(year + 1).slice(2)}`);
  const results = await Promise.allSettled([refreshEuroleague(), refreshIsrael().then(refreshIlBoxscores), refreshClub(), refreshPlayoffs()]);
  const failed = results.map((r, i) => (r.status === 'rejected' ? `${['יורוליג', 'ליגת העל', 'אתר מכבי', 'פלייאוף'][i]}: ${r.reason?.message}` : null)).filter(Boolean);
  failed.forEach((f) => console.warn('[data] נכשל –', f));
  logEvent('refresh', `עדכון מלא (${reason}) – ${Math.round((Date.now() - t0) / 1000)} שנ'${failed.length ? ` · נכשל: ${failed.join(' | ')}` : ''}`);
  if (prevSeason && prevSeason !== seasonCode(year)) {
    console.log(`[data] מעבר עונה: ${prevSeason} → ${seasonCode(year)}`);
    save('previews', {});
    save('notified', {});
    save('departures', []);
    save('signings', []);
  }
  syncHebrewNames();
  await refreshInjuries();
  warmImages(imageList()).catch(() => {});
  return state();
}

// כל התמונות שהאפליקציה מציגה: שחקני מכבי (יורוליג וליגת העל) וסמלי הקבוצות
function imageList() {
  const items = [];
  for (const p of state().roster) if (p.headshot) items.push({ src: p.headshot, w: 96, kind: 'img' }, { src: p.headshot, w: 192, kind: 'img' });
  for (const p of ilState().roster || []) if (p.photo) items.push({ src: p.photo, w: 96, kind: 'img' });
  const crests = new Set();
  for (const g of allGames()) for (const t of [g.home, g.away]) if (t.crest) crests.add(t.crest);
  for (const t of state().standings) if (t.crest) crests.add(t.crest);
  for (const c of crests) items.push({ src: c, w: 96, kind: 'logo' }, { src: c, w: 48, kind: 'logo' });
  return items;
}

// בעליית השרת: עונה פעילה לפי הנתונים השמורים (עד שהעדכון הראשון רץ)
export function restoreSeason() {
  const s = state().season;
  if (s && !process.env.SEASON_YEAR) setActiveSeasonYear(Number(s.slice(1)));
  syncHebrewNames();
}

// ---------- לוח משחקים מאוחד ----------
export function elToUnified(g) {
  return {
    id: `el${g.code}`,
    comp: 'euroleague',
    compHe: COMP_HE.euroleague,
    stage: { PI: 'פליי-אין', PO: 'פלייאוף', FF: 'פיינל פור' }[g.phase] || g.roundName?.replace('Round', 'מחזור') || '',
    date: g.date,
    status: g.status,
    venue: g.venue,
    isHome: g.home.code === TEAM,
    home: { code: g.home.code, nameHe: teamHe(g.home.code, g.home.name), score: g.home.score, crest: g.home.crest },
    away: { code: g.away.code, nameHe: teamHe(g.away.code, g.away.name), score: g.away.score, crest: g.away.crest },
    raw: g,
  };
}

const ilName = (n) => (il.isOurs(n) ? 'מכבי תל אביב' : n);
export function ilToUnified(g) {
  const ours = il.isOurs(g.home.name);
  return {
    id: g.id,
    comp: g.comp,
    compHe: COMP_HE[g.comp],
    stage: g.comp === 'league' ? (g.round ? `מחזור ${g.round}` : g.stage.replace(/^ליגת Winner סל,?\s*-?\s*/, '')) : g.stage,
    date: g.date,
    timeTBD: g.timeTBD,
    status: g.status,
    venue: '',
    isHome: ours,
    overtimes: g.overtimes,
    url: g.url,
    home: { code: ours ? TEAM : `il${g.home.teamId}`, nameHe: ilName(g.home.name), score: g.home.score ?? 0, crest: g.home.crest },
    away: { code: !ours ? TEAM : `il${g.away.teamId}`, nameHe: ilName(g.away.name), score: g.away.score ?? 0, crest: g.away.crest },
    raw: g,
  };
}

const isMaccabiName = (n) => /מכבי\s*(Rapyd\s*)?תל[- ]אביב|מכבי ת"א/.test(n || '');
export function clubToUnified(g) {
  const home = isMaccabiName(g.home.name);
  const tbd = !g.time || g.time === '00:00';
  const side = (t, ours) => ({ code: ours ? TEAM : `mc${t.short}`, nameHe: ours ? 'מכבי תל אביב' : t.short || t.name, score: t.score, crest: t.logo });
  return {
    id: g.id,
    comp: g.comp,
    compHe: g.comp === 'other' ? (g.competition || COMP_HE.other).replace('משחקי הכנה', 'משחק הכנה') : COMP_HE[g.comp],
    stage: g.phase || '',
    date: il.israelToUTC(`${g.date}T${tbd ? '20:00' : g.time}:00`),
    timeTBD: tbd,
    status: g.status === 'result' ? 'result' : 'scheduled',
    venue: g.venue,
    isHome: home,
    url: g.url,
    home: side(g.home, home),
    away: side(g.away, !home),
    raw: g,
  };
}

const ilDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
export function allGames() {
  const list = [...state().games.map(elToUnified), ...(ilState().games || []).map(ilToUnified)];
  // מאתר מכבי מוסיפים רק משחקים שלא קיימים כבר (גביע המדינה, משחקי הכנה וכו')
  const days = new Set(list.map((g) => ilDay(g.date)));
  for (const g of clubGames()) if (!days.has(g.date)) list.push(clubToUnified(g));
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

export const findGame = (id) => allGames().find((g) => g.id === id);
export const nextGame = () => allGames().find((g) => g.status !== 'result') || null;
export const lastGame = () => [...allGames()].reverse().find((g) => g.status === 'result') || null;

// ---------- מפגשי עבר ----------
async function h2hEuroleague(oppCode, beforeDate) {
  const meetings = [];
  for (let i = 0; i <= config.h2hSeasonsBack; i++) {
    const season = seasonCode(config.seasonYear - i);
    let games;
    try {
      games = i === 0 ? state().games : await el.fetchTeamGames(season, TEAM);
    } catch {
      continue;
    }
    for (const g of games) {
      if (g.status !== 'result' || g.date >= beforeDate) continue;
      if (g.home.code !== oppCode && g.away.code !== oppCode) continue;
      const home = g.home.code === TEAM;
      const us = home ? g.home.score : g.away.score;
      const them = home ? g.away.score : g.home.score;
      meetings.push({ season, code: g.code, date: g.date, comp: 'euroleague', compHe: COMP_HE.euroleague, home, us, them, win: us > them });
    }
  }
  meetings.sort((a, b) => b.date.localeCompare(a.date));
  let lastMeetingTop = null;
  if (meetings[0]) {
    const m = meetings[0];
    const k = bkey(m.season, m.code);
    let box = boxscores()[k];
    if (!box) {
      try {
        const g = await el.fetchGame(m.season, m.code);
        box = await el.fetchBoxscore(m.season, m.code, g);
        const all = boxscores();
        all[k] = box;
        save('boxscores', all);
      } catch (e) {
        console.warn('[data] h2h boxscore failed', e.message);
      }
    }
    lastMeetingTop = topPerformer(box, TEAM);
  }
  return { meetings, lastMeetingTop };
}

// במפעלים הישראליים מזהי הקבוצות משתנים בכל עונה, ולכן מתאימים לפי שם הקבוצה
const normName = (n) => n.replace(/["'״׳\s-]/g, '');
async function h2hIsrael(oppName, beforeDate) {
  const meetings = [];
  const cur = il.ilYear();
  for (let i = 0; i <= config.h2hSeasonsBack; i++) {
    const year = cur - i;
    let games;
    try {
      if (i === 0) games = ilState().games;
      else {
        const id = await il.findTeamId(year);
        games = id ? (await il.fetchTeam(id, year)).games : [];
      }
    } catch {
      continue;
    }
    for (const g of games) {
      if (g.status !== 'result' || g.date >= beforeDate) continue;
      const home = il.isOurs(g.home.name);
      const opp = home ? g.away : g.home;
      if (normName(opp.name) !== normName(oppName)) continue;
      const us = home ? g.home.score : g.away.score;
      const them = home ? g.away.score : g.home.score;
      meetings.push({ date: g.date, comp: g.comp, compHe: COMP_HE[g.comp], stage: g.stage, home, us, them, win: us > them, url: g.url });
    }
  }
  meetings.sort((a, b) => b.date.localeCompare(a.date));
  return { meetings, lastMeetingTop: null };
}

// ---------- תצוגה מקדימה ----------
export async function buildPreview(game) {
  const s = state();
  const season = s.season;
  const isEL = game.comp === 'euroleague';
  const opp = game.isHome ? game.away : game.home;
  logEvent('preview', `${game.id}: בונה דף לפני המשחק מול ${opp.nameHe}`);

  // בדיקת פצועים לפני המשחק: עדכוני המועדון + סגל עדכני
  await refreshInjuries();
  let roster = s.roster;
  try {
    roster = withoutDeparted((await el.fetchRoster(season, TEAM)).players);
  } catch {}
  const box = boxByCode(season);
  const inj = activeInjuries();

  let oppGames = [];
  let oppRoster = [];
  if (isEL) {
    try {
      oppRoster = (await el.fetchRoster(season, opp.code)).players;
      oppGames = await el.fetchTeamGames(season, opp.code);
      await ensureBoxscores(season, oppGames);
    } catch (e) {
      console.warn('[data] opponent data failed', e.message);
    }
  }
  const box2 = boxByCode(season);

  const h2hRaw = isEL ? await h2hEuroleague(opp.code, game.date) : await h2hIsrael(opp.nameHe, game.date);
  const h2h = {
    meetings: h2hRaw.meetings.slice(0, 6),
    record: { won: h2hRaw.meetings.filter((m) => m.win).length, lost: h2hRaw.meetings.filter((m) => !m.win).length },
    lastMeetingTop: h2hRaw.lastMeetingTop,
    lastMeeting: h2hRaw.meetings[0] || null,
  };

  const ilTable = ilState().table || [];
  const standingOf = (code, name) => {
    if (isEL) {
      const t = s.standings.find((x) => x.code === code);
      return t && { position: t.position, won: t.won, lost: t.lost, table: 'יורוליג' };
    }
    const t = ilTable.find((x) => (code === TEAM ? il.isOurs(x.name) : normName(x.name) === normName(name)));
    return t && { position: t.position, won: t.won, lost: t.lost, table: 'ליגת העל' };
  };

  const preview = {
    gameId: game.id,
    comp: game.comp,
    builtAt: new Date().toISOString(),
    opp: { code: opp.code, name: opp.nameHe, crest: opp.crest },
    absences: {
      ours: absences(s.games, box, roster, TEAM, inj),
      theirs: isEL ? absences(oppGames, box2, oppRoster, opp.code, []) : null,
    },
    hot: {
      ours: hotPlayers(s.games, box, TEAM),
      theirs: isEL ? hotPlayers(oppGames, box2, opp.code) : null,
      basis: 'יורוליג',
    },
    h2h,
    oppStanding: standingOf(opp.code, opp.nameHe),
    ourStanding: standingOf(TEAM),
  };
  const all = previews();
  all[game.id] = preview;
  save('previews', all);
  return preview;
}

// ---------- פציעות ידניות (מעמוד הניהול) ----------
export function setInjury({ playerCode, playerName, injury, expectedReturn, note }) {
  const list = injuries().filter((i) => i.playerCode !== playerCode);
  list.push({ playerCode, playerName, injury, expectedReturn, note, active: true, updatedAt: new Date().toISOString() });
  save('injuries', list);
}

export function clearInjury(playerCode) {
  save('injuries', injuries().filter((i) => i.playerCode !== playerCode));
}

// ---------- הסגל למשחק והחמישייה הפותחת (יורוליג) ----------
// ה-API מחזיר את רשימת השחקנים של משחק רק סמוך לפתיחה. השרת בודק את זה שוב ושוב לפני המשחק,
// וכשהרשימה מופיעה – שומר אותה בתצוגה המקדימה (ומי שבסגל כבר לא מוצג כנעדר).
export async function updateLineup(game) {
  if (game.comp !== 'euroleague' || game.status === 'result') return false;
  let box;
  try {
    box = await el.fetchBoxscore(state().season, game.raw.code, game.raw);
  } catch (e) {
    logOnChange(`lineup:${game.id}`, `error:${e.message}`, 'lineup', `${game.id}: בדיקת הסגל נכשלה – ${e.message}`);
    return false;
  }
  const side = (s) => (s?.players || []).map((p) => ({ code: p.code, name: playerHe(p.name), dorsal: p.dorsal, starter: p.starter, headshot: p.headshot }));
  const home = side(box.home);
  const away = side(box.away);
  if (!home.length && !away.length) {
    logOnChange(`lineup:${game.id}`, 'empty', 'lineup', `${game.id}: נבדק – ה-API עוד לא פרסם סגל`);
    return false;
  }
  const ours = game.isHome ? home : away;
  const theirs = game.isHome ? away : home;
  const all = previews();
  const pv = all[game.id] || (await buildPreview(game));
  const prevCount = (pv.lineup?.ours?.length || 0) + (pv.lineup?.theirs?.length || 0);
  const prevStarters = pv.lineup?.ours?.filter((p) => p.starter).length || 0;
  const nowIso = new Date().toISOString();
  const startersKnown = ours.some((p) => p.starter);
  pv.lineup = {
    ours,
    theirs,
    startersKnown,
    fetchedAt: nowIso,
    // מתי הסגל והחמישייה הופיעו לראשונה (כדי לדעת כמה זמן לפני המשחק ה-API מפרסם אותם)
    firstSeenAt: pv.lineup?.firstSeenAt || nowIso,
    startersSeenAt: pv.lineup?.startersSeenAt || (startersKnown ? nowIso : null),
  };
  all[game.id] = pv;
  save('previews', all);
  if (prevCount !== ours.length + theirs.length || prevStarters !== ours.filter((p) => p.starter).length) {
    logOnChange(`lineup:${game.id}`, `players:${ours.length}:${startersKnown}`, 'lineup', `${game.id}: נקלט סגל – ${ours.length} שחקני מכבי${startersKnown ? ', כולל חמישייה פותחת' : ', בלי חמישייה'}`);
  }
  return pv.lineup.startersKnown;
}
