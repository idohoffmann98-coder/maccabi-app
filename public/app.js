const TEAM = 'TEL';
const view = document.getElementById('view');
const TZ = 'Asia/Jerusalem';

const api = async (p) => {
  const r = await fetch(`/api/${p}`);
  if (!r.ok) throw new Error(r.status);
  return r.json();
};
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : '-');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtDate = (d, opts) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, ...opts }).format(new Date(d));
const dayDate = (d) => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'numeric' });
const hour = (d) => fmtDate(d, { hour: '2-digit', minute: '2-digit' });
// תמונות עוברות דרך השרת שלנו: מוקטנות ונשמרות בזיכרון של הטלפון (ראו src/images.js)
const b64url = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const via = (src, w, kind = 'img') => (src && /^https?:/.test(src) ? `/${kind}/${w}/${b64url(src)}` : src);
const img = (src, cls = 'avatar', alt = '') => (src ? `<img class="${cls}" src="${esc(via(src, cls.includes('lg') ? 192 : 96))}" alt="${esc(alt)}" loading="lazy" decoding="async" />` : `<div class="${cls}"></div>`);
const crest = (t, size = 52) => (t?.crest ? `<img src="${esc(via(t.crest, size > 40 ? 96 : 48, 'logo'))}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" />` : '');
const STAT_HE = { pts: 'נקודות', reb: 'ריבאונדים', ast: 'אסיסטים', pir: 'מדד' };

function countdown(date) {
  const ms = new Date(date) - Date.now();
  if (ms <= 0) return 'עכשיו';
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  if (d > 0) return `בעוד ${d} ימים ו-${h} שעות`;
  if (h > 0) return `בעוד ${h} שעות ו-${m} דק'`;
  return `בעוד ${m} דקות`;
}

const ourScore = (g) => (g.home.code === TEAM ? [g.home.score, g.away.score] : [g.away.score, g.home.score]);
const resultBadge = (g) => {
  const [us, them] = ourScore(g);
  return `<span class="badge ${us > them ? 'W' : 'L'}">${us > them ? 'נ' : 'ה'}</span>`;
};
const formBadges = (form) => `<div class="form">${(form || []).map((r) => `<span class="badge ${r === 'W' ? 'W' : 'L'}">${r === 'W' ? 'נ' : 'ה'}</span>`).join('')}</div>`;

function matchCard(g, { label, link = true } = {}) {
  const done = g.status === 'result';
  const mid = done
    ? `<div class="score"><span>${g.home.score}</span><span>-</span><span>${g.away.score}</span></div><div class="when">סיום${g.overtimes ? ' (הארכה)' : ''}</div>`
    : `<div class="big-time">${g.timeTBD ? 'טרם נקבע' : hour(g.date)}</div><div class="when">${dayDate(g.date)}</div>${g.timeTBD ? '' : `<span class="countdown">${countdown(g.date)}</span>`}`;
  // בתצוגה מימין לשמאל: קבוצת הבית מימין
  return `<div class="card">
    <div class="match-head"><span>${esc(label || '')}</span><span><span class="comp comp-${esc(g.comp)}">${esc(g.compHe)}</span> ${esc(g.stage || '')}</span></div>
    <div class="match">
      <div class="team">${crest(g.home)}<span>${esc(g.home.nameHe)}</span></div>
      <div class="mid">${mid}</div>
      <div class="team">${crest(g.away)}<span>${esc(g.away.nameHe)}</span></div>
    </div>
    ${g.venue ? `<div class="when" style="text-align:center;margin-top:8px">📍 ${esc(g.venue)}</div>` : ''}
    ${link ? `<a class="cta" href="#/game/${esc(g.id)}">${done ? 'פרטי המשחק ←' : 'לפני המשחק: פצועים, מפגשי עבר ושחקנים חמים ←'}</a>` : ''}
  </div>`;
}

const injRow = (i) => `<div class="abs"><div style="flex:1"><div><b>${esc(i.playerName)}</b></div>
  <div class="inj">🩹 ${esc(i.injury || 'פצוע')}${i.expectedReturn ? ` · היעדרות משוערת: ${esc(i.expectedReturn)}` : ''}</div>
  <div class="why">${esc(i.note || '')}${i.link ? ` · <a href="${esc(i.link)}" target="_blank" rel="noopener">לעדכון באתר מכבי ↗</a>` : ''}</div></div></div>`;

// ---------- עובדה מגניבה (משתנה בכל פתיחה) ----------
let facts = [];
function pickFact() {
  if (!facts.length) return null;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem('seenFacts') || '[]'); } catch {}
  let pool = facts.map((f, i) => i).filter((i) => !seen.includes(i));
  if (!pool.length) { seen = []; pool = facts.map((f, i) => i); }
  const i = pool[Math.floor(Math.random() * pool.length)];
  seen.push(i);
  try { localStorage.setItem('seenFacts', JSON.stringify(seen.slice(-Math.floor(facts.length * 0.8)))); } catch {}
  return facts[i];
}
let factOfVisit = null;
function renderFact() {
  const f = (factOfVisit ||= pickFact());
  const el = document.getElementById('fact');
  if (!el || !f) return;
  el.innerHTML = `<div class="label">${f.kind === 'season' ? '📊 מהעונה הנוכחית' : '📜 מההיסטוריה'} · הידעת?</div>
    <p>${esc(f.text)}</p>`;
}

// ---------- מסכים ----------
async function home() {
  const [d, f] = await Promise.all([api('home'), facts.length ? facts : api('facts')]);
  facts = f;
  if (!d.updatedAt) {
    view.innerHTML = '<div class="card empty">⏳ השרת אוסף עכשיו את הנתונים העדכניים (לוקח כדקה). נסו לרענן עוד רגע.</div>';
    setTimeout(() => location.hash.replace('#', '').replace('/', '') === '' && route(), 15000);
    return;
  }
  const s = d.summary;
  view.innerHTML = `
    <div class="fact" id="fact"></div>
    ${d.nextGame ? `<h2>המשחק הבא</h2>${matchCard(d.nextGame, { label: d.nextGame.isHome ? '🏠 משחק בית' : '✈️ משחק חוץ' })}` : ''}
    ${d.upcoming.length ? `<div class="card">${d.upcoming.map(gameRow).join('')}</div>` : ''}
    ${d.injuries.length ? `<h2>🩹 פצועים <small>מעודכן מאתר המועדון</small></h2><div class="card">${d.injuries.map(injRow).join('')}</div>` : ''}
    ${d.hot.length ? `<h2>🔥 השחקנים החמים <small>3 משחקים אחרונים לעומת ממוצע העונה</small></h2>
      <div class="card hot">${d.hot.map(hotRow).join('')}</div>` : ''}
    ${d.lastGame ? `<h2>המשחק האחרון</h2>${matchCard(d.lastGame, { label: ourScore(d.lastGame)[0] > ourScore(d.lastGame)[1] ? '✅ ניצחון' : '❌ הפסד' })}
      ${d.lastGameTop?.ours ? `<div class="card"><div class="mvp">${img(d.lastGameTop.ours.headshot)}<div><div class="line">המצטיין של מכבי</div><div class="big">${esc(d.lastGameTop.ours.name)}</div><div class="line">${d.lastGameTop.ours.pts} נק' · ${d.lastGameTop.ours.reb} ריב' · ${d.lastGameTop.ours.ast} אס' · מדד ${d.lastGameTop.ours.pir}</div></div></div></div>` : ''}` : ''}
    <h2>מאזן העונה</h2>
    <div class="records">${Object.entries(d.records).map(([k, r]) => `<div class="stat"><b>${r.won}<small class="muted"> נ' </small>${r.lost}<small class="muted"> ה'</small></b><span>${esc(r.compHe)}</span></div>`).join('')}</div>
    <h2>מכבי ביורוליג <small>${d.standing ? `מקום ${d.standing.position} בטבלה` : ''}${d.ilStanding ? ` · ליגת העל: מקום ${d.ilStanding.position}` : ''}</small></h2>
    <div class="stats-grid">
      <div class="stat"><b>${s.won}</b><span>ניצחונות</span></div>
      <div class="stat"><b>${s.lost}</b><span>הפסדים</span></div>
      <div class="stat"><b>${s.ptsFor}</b><span>נק' למשחק</span></div>
      <div class="stat"><b>${s.ptsAgainst}</b><span>ספיגה</span></div>
      <div class="stat"><b>${d.teamAvg.reb}</b><span>ריבאונדים</span></div>
      <div class="stat"><b>${d.teamAvg.ast}</b><span>אסיסטים</span></div>
      <div class="stat"><b>${d.teamAvg.threePct ?? '-'}%</b><span>מהשלוש</span></div>
      <div class="stat"><b>${s.homeWon}/${s.homeWon + s.homeLost}</b><span>ניצחונות בבית</span></div>
    </div>
    <div class="card" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center"><span class="muted">5 משחקים אחרונים</span>${formBadges(s.form)}</div>
    <h2>מובילי הקבוצה</h2>
    <div class="leaders">${d.leaders.map((l) => `<a class="card leader" href="#/player/${esc(l.code)}">${img(l.headshot)}<div><div class="val">${l.value}</div><div class="small muted">${STAT_HE[l.stat]} למשחק</div><div class="small"><b>${esc(l.name)}</b></div></div></a>`).join('')}</div>
    <div class="foot">אפליקציית אוהדים לא רשמית · נתונים: יורוליג, מנהלת ליגת העל ואתר מכבי · עודכן ${d.updatedAt ? fmtDate(d.updatedAt, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</div>`;
  renderFact();
}

const hotRow = (h) => `<a class="player-row" href="#/player/${esc(h.code)}">${img(h.headshot)}
  <div class="info"><div class="name">${esc(h.name)} ${h.level === 'rising' ? `<span class="rising">📈 בעלייה +${num(h.delta)}</span>` : `<span class="flame">🔥 +${num(h.delta)}</span>`}</div>
  <div class="trend">מדד <b>${h.recentPir}</b> לעומת ${h.seasonPir} בעונה · <b>${h.recentPts}</b> נק' לעומת ${h.seasonPts}</div>
  <div class="trend">${h.lastGames.map((g) => `${g.pts} נק' מול ${esc(g.opp)}`).join(' · ')}</div></div></a>`;

function gameRow(g) {
  const opp = g.isHome ? g.away : g.home;
  const [us, them] = ourScore(g);
  return `<a class="game-row" href="#/game/${esc(g.id)}">${crest(opp, 36)}
    <div><div class="opp">${g.isHome ? '' : '@ '}${esc(opp.nameHe)}</div><div class="meta"><span class="comp comp-${esc(g.comp)}">${esc(g.compHe)}</span> ${dayDate(g.date)} · ${g.timeTBD ? 'שעה טרם נקבעה' : hour(g.date)}</div></div>
    <div class="res">${g.status === 'result' ? `<span dir="ltr">${us} - ${them}</span> ${resultBadge(g)}` : `<span class="meta">${g.isHome ? 'בית' : 'חוץ'}</span>`}</div></a>`;
}

let gamesComp = 'all';
let gamesStatus = 'next';
async function games() {
  const list = await api('games');
  const draw = () => {
    const f = list
      .filter((g) => gamesComp === 'all' || g.comp === gamesComp || (gamesComp === 'cups' && /cup/.test(g.comp)))
      .filter((g) => gamesStatus === 'all' || (gamesStatus === 'done' ? g.status === 'result' : g.status !== 'result'));
    if (gamesStatus === 'done') f.reverse();
    view.innerHTML = `<h2>לוח משחקים <small>כל המפעלים</small></h2>
      <div class="chips">${[['all', 'הכל'], ['euroleague', 'יורוליג'], ['league', 'ליגת העל'], ['cups', 'גביעים']].map(([k, l]) => `<button class="chip ${gamesComp === k ? 'active' : ''}" data-c="${k}">${l}</button>`).join('')}</div>
      <div class="chips">${[['next', 'הבאים'], ['done', 'תוצאות'], ['all', 'הכל']].map(([k, l]) => `<button class="chip ${gamesStatus === k ? 'active' : ''}" data-s="${k}">${l}</button>`).join('')}</div>
      <div class="card">${f.map(gameRow).join('') || '<div class="empty">אין משחקים</div>'}</div>`;
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { gamesComp = b.dataset.c; draw(); }));
    view.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { gamesStatus = b.dataset.s; draw(); }));
  };
  draw();
}

function boxTable(side) {
  return `<div class="card"><h3>${esc(side.nameHe)}</h3><div class="table-wrap"><table>
    <thead><tr><th style="text-align:start">שחקן</th><th>דק'</th><th>נק'</th><th>ריב'</th><th>אס'</th><th>חט'</th><th>שלשות</th><th>מדד</th></tr></thead>
    <tbody>${side.players.map((p) => `<tr><td class="team-cell">${p.starter ? '<b>' : ''}${esc(p.nameHe)}${p.starter ? '</b>' : ''}</td><td>${p.min}</td><td><b>${p.pts}</b></td><td>${p.reb}</td><td>${p.ast}</td><td>${p.stl}</td><td>${p.fgm3}/${p.fga3}</td><td>${p.pir}</td></tr>`).join('')}</tbody>
  </table></div></div>`;
}

function absRow(a) {
  const why = a.source === 'lineup' ? 'לא בסגל למשחק'
    : a.missedGames ? `לא שיחק ב-${num(a.missedGames)} ${a.missedGames === 1 ? 'משחק היורוליג האחרון' : 'משחקי היורוליג האחרונים'}` : '';
  return `<div class="abs">${img(a.headshot)}<div><div><b>${esc(a.name)}</b></div>
    ${a.injury ? `<div class="inj">🩹 ${esc(a.injury)}${a.expectedReturn ? ` · חזרה משוערת: ${esc(a.expectedReturn)}` : ''}</div>` : ''}
    <div class="why">${why}${a.note ? `${why ? ' · ' : ''}${esc(a.note)}` : ''}${a.link ? ` · <a href="${esc(a.link)}" target="_blank" rel="noopener">לעדכון ↗</a>` : ''}</div></div></div>`;
}

// כשהסגל פורסם: "לא בסגל למשחק". לפני כן: פצועים מאושרים בנפרד, ו"לא שיחקו לאחרונה" (ייתכן שישחקו)
function absList(list, lineupKnown) {
  if (!list.length) return `<div class="empty">${lineupKnown ? 'כל השחקנים בסגל 💪' : 'אין נעדרים ידועים 💪'}</div>`;
  if (lineupKnown) return list.map(absRow).join('');
  const injured = list.filter((a) => a.source !== 'auto' || a.injury);
  const recent = list.filter((a) => a.source === 'auto' && !a.injury);
  return `${injured.map(absRow).join('')}
    ${recent.length ? `<div class="abs-group">לא שיחקו לאחרונה · ייתכן שישחקו</div>${recent.map(absRow).join('')}` : ''}`;
}

function lineupView(lu, oppName) {
  const team = (name, list) => {
    if (!list?.length) return '';
    const starters = list.filter((p) => p.starter);
    const rest = list.filter((p) => !p.starter);
    const chip = (p) => `<span class="lchip">${img(p.headshot, 'avatar sm')}<span>${esc(String(Number(p.dorsal)))} ${esc(p.name)}</span></span>`;
    return `<div class="card"><h3>${esc(name)}</h3>
      ${starters.length ? `<div class="lgroup">חמישייה פותחת</div><div class="lchips">${starters.map(chip).join('')}</div><div class="lgroup">מהספסל</div>` : ''}
      <div class="lchips">${(starters.length ? rest : list).map(chip).join('')}</div></div>`;
  };
  return `<h2>📋 ${lu.startersKnown ? 'הרכבים' : 'הסגל למשחק'} <small>עודכן ${fmtDate(lu.fetchedAt, { hour: '2-digit', minute: '2-digit' })}</small></h2>
    <div class="split">${team('מכבי', lu.ours)}${team(oppName, lu.theirs)}</div>`;
}

async function game(id) {
  const d = await api(`games/${esc(id)}`);
  const g = d.game;
  let html = `${backLink('#/games', 'חזרה ללוח המשחקים')}${matchCard(g, { link: false })}`;
  if (g.url) {
    const site = g.id.startsWith('mc') ? 'באתר מכבי' : 'באתר מנהלת הליגה';
    html += `<a class="cta" href="${esc(g.url)}" target="_blank" rel="noopener">${g.status === 'result' ? `סטטיסטיקה מלאה ${site} ↗` : `דף המשחק ${site} ↗`}</a>`;
  }
  if (d.box) {
    if (d.top?.overall) html += `<h2>⭐ השחקן המוביל במשחק</h2><div class="card"><div class="mvp">${img(d.top.overall.headshot, 'avatar lg')}<div><div class="big">${esc(d.top.overall.name)}</div><div class="line">${esc(d.top.overall.teamName)}</div><div class="line">${d.top.overall.pts} נק' · ${d.top.overall.reb} ריב' · ${d.top.overall.ast} אס' · מדד ${d.top.overall.pir}</div></div></div></div>`;
    html += `<h2>סטטיסטיקה</h2>${boxTable(d.box.home)}${boxTable(d.box.away)}`;
  }
  const p = d.preview;
  if (p && g.status !== 'result') {
    const h = p.h2h;
    const theirsAbs = p.absences.theirs;
    const lk = !!p.absences.lineupKnown;
    html += `${p.lineup ? lineupView(p.lineup, p.opp.name) : ''}
      <h2>🩹 ${lk ? 'לא בסגל למשחק' : 'פצועים ונעדרים'} <small>${lk ? 'לפי הסגל הרשמי' : `נבדק ${fmtDate(p.builtAt, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`}</small></h2>
      ${!lk && g.comp === 'euroleague' ? '<div class="small muted" style="margin:-4px 2px 8px">הסגל הרשמי והחמישייה הפותחת יתעדכנו כאן סמוך למשחק</div>' : ''}
      <div class="${theirsAbs ? 'split' : ''}"><div class="card"><h3>מכבי</h3>${absList(p.absences.ours, lk)}</div>${theirsAbs ? `<div class="card"><h3>${esc(p.opp.name)}</h3>${absList(theirsAbs, lk)}</div>` : ''}</div>
      <h2>⚔️ מפגשי עבר מול ${esc(p.opp.name)} <small>העונה ושתי העונות הקודמות</small></h2>
      <div class="card">${h.meetings.length ? `<div class="rec"><div class="w"><b>${h.record.won}</b><span class="small muted">ניצחונות מכבי</span></div><div class="l"><b>${h.record.lost}</b><span class="small muted">ניצחונות ${esc(p.opp.name)}</span></div></div>
      <div class="small muted" style="text-align:start">תוצאה: מכבי - יריבה</div>
      ${h.meetings.map((m) => `<div class="h2h"><span><span class="badge ${m.win ? 'W' : 'L'}">${m.win ? 'נ' : 'ה'}</span> ${fmtDate(m.date, { day: 'numeric', month: 'numeric', year: 'numeric' })} · ${m.home ? 'בבית' : 'בחוץ'} · <span class="comp comp-${esc(m.comp)}">${esc(m.compHe)}</span></span><span class="sc" dir="ltr">${m.us} - ${m.them}</span></div>`).join('')}`
      : '<div class="empty">אין מפגשים קודמים בעונות האחרונות</div>'}</div>
      ${h.lastMeetingTop?.overall ? `<h2>⭐ המוביל במפגש האחרון</h2><div class="card"><div class="mvp">${img(h.lastMeetingTop.overall.headshot, 'avatar lg')}<div><div class="big">${esc(h.lastMeetingTop.overall.name)}</div><div class="line">${esc(h.lastMeetingTop.overall.teamName)}</div><div class="line">${h.lastMeetingTop.overall.pts} נק' · ${h.lastMeetingTop.overall.reb} ריב' · ${h.lastMeetingTop.overall.ast} אס' · מדד ${h.lastMeetingTop.overall.pir}</div></div></div>
        ${h.lastMeetingTop.ours && h.lastMeetingTop.ours.code !== h.lastMeetingTop.overall.code ? `<div class="small muted" style="margin-top:8px">המצטיין של מכבי: <b>${esc(h.lastMeetingTop.ours.name)}</b> – ${h.lastMeetingTop.ours.pts} נק', מדד ${h.lastMeetingTop.ours.pir}</div>` : ''}</div>`
        : h.lastMeeting?.url ? `<a class="cta" href="${esc(h.lastMeeting.url)}" target="_blank" rel="noopener">המובילים במפגש האחרון – באתר המנהלת ↗</a>` : ''}
      ${(() => {
        const cards = [['מכבי', p.hot.ours], [p.opp.name, p.hot.theirs]].filter(([, l]) => l && l.length);
        return cards.length ? `<h2>🔥 שחקנים חמים <small>לפי משחקי היורוליג האחרונים</small></h2>
          <div class="${cards.length > 1 ? 'split' : ''}">${cards.map(([n, l]) => `<div class="card hot"><h3>${esc(n)}</h3>${l.map(hotRow).join('')}</div>`).join('')}</div>` : '';
      })()}
      ${p.oppStanding ? `<h2>בטבלה <small>${esc(p.oppStanding.table)}</small></h2><div class="card"><div class="h2h"><span>מכבי – מקום ${p.ourStanding?.position ?? '-'}</span><span>${p.ourStanding?.won ?? 0} נ' / ${p.ourStanding?.lost ?? 0} ה'</span></div><div class="h2h"><span>${esc(p.opp.name)} – מקום ${p.oppStanding.position}</span><span>${p.oppStanding.won} נ' / ${p.oppStanding.lost} ה'</span></div></div>` : ''}`;
  } else if (g.status !== 'result') {
    html += `<div class="card empty" style="margin-top:10px">התצוגה המקדימה (פצועים, מפגשי עבר ושחקנים חמים) תתעדכן לקראת המשחק.</div>`;
  }
  view.innerHTML = html;
}

let playersSort = 'pts';
let playersComp = 'euroleague';
async function players() {
  const d = await api('players');
  const draw = () => {
    const src = playersComp === 'euroleague' ? d.euroleague.filter((p) => p.onRoster || p.gp) : playersComp === 'combined' ? d.combined : d.league;
    const rows = [...src].sort((a, b) => (b[playersSort] || 0) - (a[playersSort] || 0));
    const row = (p) => {
      const games = playersComp === 'combined' ? `${p.gpEl || 0} יורוליג + ${p.gpLeague || 0} ליגה` : `${p.gp || 0} משחקים`;
      const inner = `${p.headshot ? img(p.headshot) : `<div class="avatar num">${esc(String(Number(p.dorsal)))}</div>`}
        <div class="info"><div class="name">${esc(p.name)}${p.injury ? ' <span title="פצוע">🩹</span>' : ''}</div><div class="sub">#${esc(String(Number(p.dorsal)))}${p.positionHe ? ` · ${esc(p.positionHe)}` : ''} · ${games}</div></div>
        <div class="nums"><div><b>${p.pts ?? '-'}</b>נק'</div><div><b>${p.reb ?? '-'}</b>ריב'</div><div><b>${p.ast ?? '-'}</b>אס'</div><div><b>${p.pir ?? '-'}</b>מדד</div></div>`;
      return p.code ? `<a class="player-row" href="#/player/${esc(p.code)}">${inner}</a>` : `<div class="player-row">${inner}</div>`;
    };
    view.innerHTML = `<h2>שחקני מכבי <small>ממוצעים למשחק</small></h2>
      <div class="chips">${[['euroleague', 'יורוליג'], ['league', 'ליגת העל'], ['combined', 'משולב']].map(([k, l]) => `<button class="chip ${playersComp === k ? 'active' : ''}" data-c="${k}">${l}</button>`).join('')}</div>
      ${playersComp === 'combined' ? '<div class="small muted" style="margin:-4px 2px 10px">ממוצע משוקלל של משחקי היורוליג וליגת העל (לפי מספר המשחקים בכל מפעל)</div>' : ''}
      <div class="chips">${['pts', 'reb', 'ast', 'pir'].map((k) => `<button class="chip ${playersSort === k ? 'active' : ''}" data-s="${k}">${STAT_HE[k]}</button>`).join('')}</div>
      ${d.pending?.length ? `<div class="card"><h3>🆕 הצטרפו לאחרונה</h3>${d.pending.map((n) => `<div class="player-row"><div class="avatar num">?</div><div class="info"><div class="name">${esc(n.name)}</div><div class="sub">הודעת המועדון ${fmtDate(n.date, { day: 'numeric', month: 'numeric' })} · עוד לא ברשימה הרשמית · <a href="${esc(n.link)}" target="_blank" rel="noopener">לכתבה ↗</a></div></div></div>`).join('')}</div>` : ''}
      <div class="card">${rows.map(row).join('') || '<div class="empty">אין נתונים עדיין</div>'}</div>
      ${playersComp === 'league' && d.leagueTeamAvg ? `<h2>מכבי בליגת העל</h2><div class="stats-grid">
        <div class="stat"><b>${d.leagueTeamAvg.pts}</b><span>נק' למשחק</span></div><div class="stat"><b>${d.leagueTeamAvg.reb}</b><span>ריבאונדים</span></div>
        <div class="stat"><b>${d.leagueTeamAvg.ast}</b><span>אסיסטים</span></div><div class="stat"><b>${esc((d.leagueTeamAvg.fg3.match(/\(([^)]+)\)/) || [])[1] || '-')}</b><span>מהשלוש</span></div></div>` : ''}`;
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { playersComp = b.dataset.c; draw(); }));
    view.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { playersSort = b.dataset.s; draw(); }));
  };
  draw();
}

async function player(code) {
  const p = await api(`players/${esc(code)}`);
  const age = p.birthDate ? Math.floor((Date.now() - new Date(p.birthDate)) / 31557600000) : null;
  view.innerHTML = `${backLink('#/players', 'חזרה לשחקנים')}
    <div class="card profile">${img(p.headshot, 'avatar lg')}<div><h1>${esc(p.name)}</h1>
      <div class="muted">#${esc(p.dorsal)} · ${esc(p.positionHe || '')}${age ? ` · גיל ${age}` : ''}${p.height ? ` · ${p.height} ס"מ` : ''}</div>
      ${p.injury ? `<div class="inj" style="color:var(--loss);font-weight:700;margin-top:4px">🩹 ${esc(p.injury.injury)}${p.injury.expectedReturn ? ` · היעדרות: ${esc(p.injury.expectedReturn)}` : ''}</div>` : ''}</div></div>
    ${p.league ? `<h2>ליגת העל <small>${num(p.league.gp)} משחקים</small></h2><div class="stats-grid">
      <div class="stat"><b>${num(p.league.pts)}</b><span>נקודות</span></div><div class="stat"><b>${num(p.league.reb)}</b><span>ריבאונדים</span></div>
      <div class="stat"><b>${num(p.league.ast)}</b><span>אסיסטים</span></div><div class="stat"><b>${num(p.league.pir)}</b><span>מדד</span></div>
      <div class="stat"><b>${num(p.league.min)}</b><span>דקות</span></div><div class="stat"><b>${num(p.league.fg2Pct)}%</b><span>מ-2</span></div>
      <div class="stat"><b>${num(p.league.threePct)}%</b><span>מהשלוש</span></div><div class="stat"><b>${num(p.league.ftPct)}%</b><span>מהעונשין</span></div></div>
      ${p.leagueOnly ? '' : '<h2>יורוליג</h2>'}` : ''}
    ${p.leagueOnly ? '' : p.gp ? `<div class="stats-grid" style="margin-top:10px">
      <div class="stat"><b>${p.pts}</b><span>נקודות</span></div><div class="stat"><b>${p.reb}</b><span>ריבאונדים</span></div>
      <div class="stat"><b>${p.ast}</b><span>אסיסטים</span></div><div class="stat"><b>${p.pir}</b><span>מדד</span></div>
      <div class="stat"><b>${p.min}</b><span>דקות</span></div><div class="stat"><b>${p.fgPct ?? '-'}%</b><span>מהשדה</span></div>
      <div class="stat"><b>${p.threePct ?? '-'}%</b><span>מהשלוש</span></div><div class="stat"><b>${p.ftPct ?? '-'}%</b><span>מהעונשין</span></div></div>
    <h2>משחק אחר משחק</h2>
    <div class="card"><div class="table-wrap"><table><thead><tr><th style="text-align:start">יריבה</th><th>דק'</th><th>נק'</th><th>ריב'</th><th>אס'</th><th>מדד</th></tr></thead>
    <tbody>${p.games.map((g) => `<tr><td class="team-cell"><a href="#/game/${esc(g.gameCode)}">${esc(g.oppName)}</a></td><td>${g.min}</td><td><b>${g.pts}</b></td><td>${g.reb}</td><td>${g.ast}</td><td>${g.pir}</td></tr>`).join('')}</tbody></table></div></div>`
    : '<div class="card empty" style="margin-top:10px">עדיין לא שיחק ביורוליג העונה</div>'}`;
}

let standingsComp = 'euroleague';
let standingsView = 'playoffs';

// כרטיס סדרת פלייאוף
function seriesCard(sr) {
  const byCode = Object.fromEntries(sr.teams.map((t) => [t.code, t]));
  const played = sr.games.filter((g) => g.status === 'result');
  const status = sr.decided ? 'הוכרעה' : sr.leader ? `${byCode[sr.leader].name} מובילה` : played.length ? 'שוויון' : 'טרם החלה';
  const row = (t) => `<div class="srow ${sr.winner === t.code ? 'won' : sr.decided ? 'out' : ''} ${t.ours ? 'ours' : ''}">
      ${crest({ crest: t.crest, nameHe: t.name, code: t.ours ? TEAM : '' }, 26)}<span class="sname">${esc(t.name)}</span>
      <b class="swins">${num(t.wins)}</b>${sr.winner === t.code ? '<span class="tick" aria-label="עלתה">✓</span>' : ''}</div>`;
  const chip = (g, i) => {
    const hs = num(g.homeScore), as = num(g.awayScore);
    const done = g.status === 'result';
    const w = done ? byCode[hs > as ? g.home : g.away] : null;
    const label = done ? `${w ? crest({ crest: w.crest, nameHe: w.name, code: w.ours ? TEAM : '' }, 14) : ''}<span dir="ltr">${Math.max(hs, as)}-${Math.min(hs, as)}</span>` : fmtDate(g.date, { day: 'numeric', month: 'numeric' });
    const href = sr.ours ? `#/game/${esc(g.id)}` : g.url && /^https:\/\//.test(g.url) ? esc(g.url) : null;
    const inner = `<span class="gnum">${sr.games.length > 1 ? `מ${i + 1}` : ''}</span>${label}`;
    return href ? `<a class="gchip ${done ? '' : 'next'}" href="${href}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>` : `<span class="gchip ${done ? '' : 'next'}">${inner}</span>`;
  };
  return `<div class="series ${sr.ours ? 'ours' : ''}">
    <div class="series-head"><span>${esc(sr.label || '')}</span><span class="sstatus ${sr.decided ? 'done' : ''}">${esc(status)}</span></div>
    ${sr.teams.map(row).join('')}
    <div class="sgames">${sr.games.map(chip).join('')}</div></div>`;
}

// ---- עץ פלייאוף ----
// שלבי העץ: סדרות פלייאוף / רבע גמר → חצי גמר → גמר. פליי-אין ומקום 3 מוצגים בנפרד.
function treeRounds(rounds) {
  const out = [];
  for (const r of rounds) {
    if (r.key === 'pi' || /פליי-אין/.test(r.name)) continue;
    if (r.key === 'ff') {
      const semis = r.series.filter((sr) => sr.label === 'חצי גמר');
      const fin = r.series.filter((sr) => sr.label === 'גמר');
      if (semis.length) out.push({ name: 'חצי גמר', series: semis });
      if (fin.length) out.push({ name: 'גמר', series: fin });
      continue;
    }
    out.push({ name: r.name.replace(/\s*\(.*\)/, '').replace(/^סדרת /, ''), series: r.series });
  }
  // משבצות ריקות לשלבים שעוד לא נקבעו (עד הגמר)
  const names = { 2: 'חצי גמר', 1: 'גמר' };
  while (out.length && out[out.length - 1].series.length > 1) {
    const n = Math.ceil(out[out.length - 1].series.length / 2);
    out.push({ name: names[n] || 'שלב הבא', series: Array.from({ length: n }, () => null) });
  }
  // סידור: הסדרות שמזינות כל משבצת בשלב הבא יושבות אחת ליד השנייה
  for (let i = out.length - 2; i >= 0; i--) {
    const next = out[i + 1].series;
    const cur = [...out[i].series];
    const ordered = [];
    for (const nx of next) {
      if (!nx) continue;
      const codes = new Set(nx.teams.map((t) => t.code));
      for (const sr of cur.filter((c) => c && c.teams.some((t) => codes.has(t.code)))) {
        ordered.push(sr);
        cur.splice(cur.indexOf(sr), 1);
      }
    }
    out[i].series = [...ordered, ...cur];
  }
  return out;
}

function bracketMatch(sr) {
  if (!sr) return `<div class="bmatch empty"><div class="bteam"><span class="bname">?</span></div><div class="bteam"><span class="bname">?</span></div></div>`;
  const row = (t) => `<div class="bteam ${sr.winner === t.code ? 'won' : sr.decided ? 'out' : ''} ${t.ours ? 'ours' : ''}">
    ${crest({ crest: t.crest, nameHe: t.name, code: t.ours ? TEAM : '' }, 18)}<span class="bname">${esc(t.name)}</span><b>${num(t.wins)}</b></div>`;
  return `<div class="bmatch ${sr.ours ? 'ours' : ''}">${sr.teams.map(row).join('')}</div>`;
}

function bracketView(tree) {
  const col = (r, i) => {
    const slots = r.series.map((sr) => `<div class="bslot">${bracketMatch(sr)}</div>`);
    const body = i < tree.length - 1 && slots.length > 1
      ? Array.from({ length: Math.ceil(slots.length / 2) }, (_, k) => `<div class="bpair">${slots.slice(k * 2, k * 2 + 2).join('')}</div>`).join('')
      : slots.join('');
    return `<div class="bround ${i === 0 ? 'first' : ''} ${i === tree.length - 1 ? 'last' : ''}">${body}</div>`;
  };
  return `<div class="bracket-wrap"><div class="bheads">${tree.map((r) => `<div>${esc(r.name)}</div>`).join('')}</div>
    <div class="bracket">${tree.map(col).join('')}</div></div>`;
}

function playoffsView(rounds) {
  const tree = treeRounds(rounds);
  const fin = tree[tree.length - 1]?.series[0];
  const champ = fin?.winner ? fin.teams.find((t) => t.code === fin.winner) : null;
  const extra = rounds.filter((r) => r.key === 'pi' || /פליי-אין/.test(r.name));
  const third = rounds.flatMap((r) => r.series.filter((sr) => /מקום 3/.test(sr.label || '')));
  return `${champ ? `<div class="champ ${champ.ours ? 'ours' : ''}">🏆 ${champ.ours ? 'מכבי תל אביב אלופה!' : `האלופה: ${esc(champ.name)}`}</div>` : ''}
    ${extra.map((r) => `<h3 class="round-title">${esc(r.name)}</h3><div class="pi-row">${r.series.map(bracketMatch).join('')}</div>`).join('')}
    ${tree.length ? bracketView(tree) : ''}
    ${third.length ? `<h3 class="round-title">משחק על מקום 3</h3><div class="pi-row">${third.map(bracketMatch).join('')}</div>` : ''}
    <details class="po-details"><summary>תוצאות כל המשחקים בסדרות</summary>
      ${rounds.map((r) => `<h3 class="round-title">${esc(r.name)}</h3><div class="series-grid">${r.series.map(seriesCard).join('')}</div>`).join('')}
    </details>`;
}

async function standings() {
  const d = await api('standings');
  const draw = () => {
    const el = standingsComp === 'euroleague';
    const t = el ? d.euroleague : d.league;
    const po = d.playoffs?.[standingsComp];
    const showPo = po && po.length && standingsView === 'playoffs';
    const table = `<div class="card table-wrap"><table><thead><tr><th>#</th><th style="text-align:start">קבוצה</th><th>מש'</th><th>נ'</th><th>ה'</th><th>הפרש</th>${el ? '<th>כושר</th>' : "<th>נק'</th>"}</tr></thead>
      <tbody>${t.teams.map((x) => `<tr class="${x.us ? 'us' : ''} ${el ? (x.position <= 6 ? 'zone-po' : x.position <= 10 ? 'zone-pi' : '') : x.position <= 8 ? 'zone-po' : ''}">
        <td>${num(x.position)}</td><td class="team-cell"><div>${x.crest ? `<img src="${esc(via(x.crest, 48, 'logo'))}" alt="" loading="lazy" />` : ''}${esc(x.nameHe)}</div></td>
        <td>${num(x.played)}</td><td>${num(x.won)}</td><td>${num(x.lost)}</td><td dir="ltr">${esc(x.diff)}</td><td>${el ? formBadges(x.form.slice(-3)) : num(x.points)}</td></tr>`).join('')}</tbody></table>
      <div class="legend">${el ? '<span><i style="background:var(--win)"></i>פלייאוף (1-6)</span><span><i style="background:#e6a700"></i>פליי-אין (7-10)</span>' : '<span><i style="background:var(--win)"></i>פלייאוף (1-8)</span>'}</div></div>`;
    view.innerHTML = `<h2>${el ? 'יורוליג' : 'ליגת העל'} <small>${showPo ? 'פלייאוף' : el && t.round ? `עונה סדירה · אחרי מחזור ${num(t.round)}` : 'עונה סדירה'}</small></h2>
      <div class="chips">${[['euroleague', 'יורוליג'], ['league', 'ליגת העל']].map(([k, l]) => `<button class="chip ${standingsComp === k ? 'active' : ''}" data-c="${k}">${l}</button>`).join('')}</div>
      ${po && po.length ? `<div class="chips">${[['playoffs', '🏆 פלייאוף'], ['table', 'עונה סדירה']].map(([k, l]) => `<button class="chip ${standingsView === k ? 'active' : ''}" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
      ${showPo ? playoffsView(po) : table}`;
    view.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { standingsComp = b.dataset.c; draw(); }));
    view.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { standingsView = b.dataset.v; draw(); }));
  };
  draw();
}

// ---------- ניתוב ----------
const routes = [
  [/^#?\/?$/, home, 'home'],
  [/^#\/games$/, games, 'games'],
  [/^#\/game\/(\w+)$/, game, 'games'],
  [/^#\/players$/, players, 'players'],
  [/^#\/player\/(\w+)$/, player, 'players'],
  [/^#\/standings$/, standings, 'standings'],
];
// היסטוריית ניווט בתוך האפליקציה: כפתור "חזרה" מחזיר למסך שממנו באמת הגעת (ולמקום בגלילה)
const navStack = []; // [{ hash, scroll }]
const BACK_LABEL = (h) =>
  /^#?\/?$/.test(h) ? 'חזרה למסך הבית'
  : h === '#/games' ? 'חזרה ללוח המשחקים'
  : h === '#/players' ? 'חזרה לשחקנים'
  : h === '#/standings' ? 'חזרה לטבלה'
  : h.startsWith('#/game/') ? 'חזרה למשחק'
  : h.startsWith('#/player/') ? 'חזרה לשחקן' : 'חזרה';
function backLink(fallbackHash, fallbackLabel) {
  const prev = navStack[navStack.length - 2];
  return prev
    ? `<a class="back" href="${esc(prev.hash)}" data-back>→ ${BACK_LABEL(prev.hash)}</a>`
    : `<a class="back" href="${esc(fallbackHash)}">→ ${fallbackLabel}</a>`;
}
view.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-back]');
  if (a && navStack.length > 1) {
    e.preventDefault();
    history.back();
  }
});

async function route() {
  const h = location.hash || '#/';
  // חזרה אחורה (כפתור החזרה או כפתור "אחורה" של הטלפון) מול מעבר למסך חדש
  let restore = 0;
  if (navStack.length > 1 && navStack[navStack.length - 2].hash === h) {
    navStack.pop();
    restore = navStack[navStack.length - 1].scroll || 0;
  } else if (navStack[navStack.length - 1]?.hash !== h) {
    if (navStack.length) navStack[navStack.length - 1].scroll = window.scrollY;
    // מעבר בין לשוניות התחתונות מתחיל היסטוריה חדשה
    if (/^#?\/?$|^#\/(games|players|standings)$/.test(h)) navStack.length = 0;
    navStack.push({ hash: h, scroll: 0 });
  }
  for (const [re, fn, tab] of routes) {
    const m = h.match(re);
    if (!m) continue;
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
    view.innerHTML = '<div class="loading">טוען…</div>';
    try { await fn(...m.slice(1)); } catch (e) { view.innerHTML = `<div class="empty">אופס, לא הצלחנו לטעון את הנתונים (${esc(e.message)})</div>`; }
    window.scrollTo(0, restore);
    return;
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', route);
route();

// ---------- PWA + פוש ----------
const dlg = document.getElementById('pushDialog');
const bell = document.getElementById('bell');
const status = document.getElementById('pushStatus');
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let swReg = null;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(async (reg) => {
    swReg = reg;
    const sub = await reg.pushManager?.getSubscription();
    bell.classList.toggle('on', !!sub);
  });
}

const b64ToU8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

bell.onclick = async () => {
  document.getElementById('iosHint').hidden = !(isIOS && !standalone);
  const sub = await swReg?.pushManager?.getSubscription();
  status.textContent = !('PushManager' in window) ? 'הדפדפן הזה לא תומך בהתראות פוש.' : sub ? '✅ ההתראות פעילות במכשיר הזה.' : 'קבלו התראה כשהמשחק מתחיל ובסיומים מותחים.';
  if (sub) {
    const prefs = await fetch('/api/push/prefs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).then((r) => r.json()).catch(() => null);
    if (prefs) { document.getElementById('prefStart').checked = prefs.start; document.getElementById('prefClose').checked = prefs.close; }
  }
  dlg.showModal();
};

document.getElementById('pushOn').onclick = async () => {
  try {
    if (!swReg) throw new Error('Service worker לא זמין');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { status.textContent = 'לא אושרה הרשאה להתראות. אפשר לשנות בהגדרות הדפדפן.'; return; }
    const { publicKey } = await api('push/key');
    const sub = (await swReg.pushManager.getSubscription()) || (await swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) }));
    await fetch('/api/push/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subscription: sub, prefs: { start: document.getElementById('prefStart').checked, close: document.getElementById('prefClose').checked } }),
    });
    bell.classList.add('on');
    status.textContent = '✅ מעולה! ההתראות הופעלו ונשמרו.';
  } catch (e) {
    status.textContent = `לא הצלחנו להפעיל התראות: ${e.message}`;
  }
};
document.getElementById('pushOff').onclick = async () => {
  const sub = await swReg?.pushManager?.getSubscription();
  if (sub) {
    await fetch('/api/push/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    await sub.unsubscribe();
  }
  bell.classList.remove('on');
  status.textContent = 'ההתראות כובו.';
};
