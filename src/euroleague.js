// לקוח ל-API הציבורי של היורוליג (פיד הנתונים הרשמי)
import { config } from './config.js';

const V2 = 'https://feeds.incrowdsports.com/provider/euroleague-feeds/v2/competitions';
const V3 = 'https://feeds.incrowdsports.com/provider/euroleague-feeds/v3/competitions';

async function getJSON(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw lastErr;
}

const c = config.competition;

export async function fetchTeamGames(season, team) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/games?teamCode=${team}`);
  return (j.data || []).map(normalizeGame);
}

export async function fetchGame(season, code) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/games/${code}`);
  return normalizeGame(j.data || j);
}

export async function fetchBoxscore(season, code, game) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/games/${code}/stats`);
  const side = (s, teamCode) => ({
    code: teamCode,
    coach: s?.coach?.name || '',
    // לפני המשחק ה-API עשוי להחזיר שחקן בלי סטטיסטיקה (stats: null) – לא מניחים שהשדות קיימים
    players: (s?.players || [])
      .filter((p) => p?.player?.person?.code)
      .map((p) => {
        const st = p.stats || {};
        return {
          code: p.player.person.code,
          name: p.player.person.name,
          dorsal: p.player.dorsal ?? st.dorsal ?? '',
          headshot: p.player.images?.headshot || null,
          min: Math.round((st.timePlayed || 0) / 60),
          sec: st.timePlayed || 0,
          pts: st.points || 0,
          reb: st.totalRebounds || 0,
          ast: st.assistances || 0,
          stl: st.steals || 0,
          blk: st.blocksFavour || 0,
          tov: st.turnovers || 0,
          pir: st.valuation || 0,
          fgm2: st.fieldGoalsMade2 || 0, fga2: st.fieldGoalsAttempted2 || 0,
          fgm3: st.fieldGoalsMade3 || 0, fga3: st.fieldGoalsAttempted3 || 0,
          ftm: st.freeThrowsMade || 0, fta: st.freeThrowsAttempted || 0,
          pm: st.plusMinus || 0,
          starter: !!st.startFive,
        };
      }),
    total: s?.total || null,
  });
  return {
    code,
    season,
    home: side(j.local, game.home.code),
    away: side(j.road, game.away.code),
  };
}

export async function fetchRoster(season, team) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/clubs/${team}/people`);
  const list = Array.isArray(j) ? j : j.data || [];
  const players = list
    .filter((p) => p.type === 'J' && p.active)
    .map((p) => ({
      code: p.person.code,
      name: p.person.name,
      dorsal: p.dorsal,
      position: p.positionName,
      country: p.person.country?.name || '',
      birthDate: p.person.birthDate,
      height: p.person.height || null,
      headshot: p.images?.headshot || null,
      startDate: p.startDate || null,
    }));
  const coach = list.find((p) => p.type === 'E')?.person?.name || '';
  return { players, coach };
}

export async function fetchStandings(season, round) {
  const j = await getJSON(`${V3}/${c}/seasons/${season}/rounds/${round}/basicstandings`);
  return (j.teams || []).map((t) => ({
    position: t.position,
    code: t.club.code,
    name: t.club.editorialName || t.club.abbreviatedName || t.club.name,
    crest: t.club.images?.crest || null,
    played: t.gamesPlayed,
    won: t.gamesWon,
    lost: t.gamesLost,
    pct: t.winPercentage,
    diff: t.pointsDifference,
    pf: t.pointsFor,
    pa: t.pointsAgainst,
    home: t.homeRecord,
    away: t.awayRecord,
    form: t.last5Form || [],
  }));
}

export function normalizeGame(g) {
  const team = (t) => ({
    code: t.code,
    name: t.editorialName || t.abbreviatedName || t.name,
    score: t.score ?? 0,
    crest: t.imageUrls?.crest || null,
    quarters: t.quarters || null,
  });
  return {
    code: g.code,
    season: g.season?.code,
    round: g.round?.round,
    roundName: g.round?.name,
    phase: g.phaseType?.code,
    date: g.date,
    status: g.status, // confirmed | result | (live statuses)
    quarter: g.quarter,
    remainingTime: g.remainingTime,
    minute: g.minute,
    venue: g.venue?.name || '',
    audience: g.audience || null,
    home: team(g.home),
    away: team(g.away),
  };
}

export const isFinished = (g) => g.status === 'result';
export const isScheduled = (g) => ['confirmed', 'scheduled', 'pending', 'postponed'].includes(g.status);
export const isLive = (g) => !isFinished(g) && !isScheduled(g);

// משחקי שלב מסוים בעונה (כל הקבוצות): PI = פליי-אין, PO = פלייאוף, FF = פיינל פור
export async function fetchPhaseGames(season, phase) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/games?phaseTypeCode=${phase}&limit=100`);
  return (j.data || []).map((g) => ({ ...normalizeGame(g), group: g.group?.name || '' }));
}

// רשימת המחזורים בעונה (עם טווח התאריכים של כל מחזור)
export async function fetchRounds(season) {
  const j = await getJSON(`${V2}/${c}/seasons/${season}/rounds`);
  return (j.data || []).map((r) => ({ round: r.round, phase: r.phaseTypeCode, start: r.minGameStartDate, end: r.maxGameStartDate }));
}

// הטבלה העדכנית של העונה הסדירה – לפי המחזור הנוכחי בכל הליגה (לא לפי המחזור של מכבי).
// מחזור שעוד לא שוחק בו אף משחק מחזיר טבלה ריקה, ואז לוקחים את המחזור הקודם.
export async function fetchCurrentStandings(season, now = new Date()) {
  const iso = now.toISOString().slice(0, 19);
  const rounds = (await fetchRounds(season)).filter((r) => r.phase === 'RS' && r.start <= iso).sort((a, b) => b.round - a.round);
  for (const r of rounds.slice(0, 3)) {
    const teams = await fetchStandings(season, r.round).catch(() => []);
    if (teams.length) return { round: r.round, teams };
  }
  return null;
}
