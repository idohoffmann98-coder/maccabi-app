// תוצאה חיה במשחקי ליגת העל, ממערכת הסטטיסטיקה בזמן אמת של הליגה (Segev Stats).
// אתר המנהלת מקשר לכל משחק לדף "סטטיסטיקה בזמן אמת" עם מזהה משלו (game_id), והדף הזה
// טוען את הנתונים מכתובת ציבורית שמחזירה תוצאה, רבע, שעון, וסטטיסטיקה לפי מספר חולצה.
const SEGEV = 'https://stats.segevstats.com/realtimestat_heb';
const UA = { 'user-agent': 'Mozilla/5.0 (fan-app)' };

async function get(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// המזהה במערכת הסטטיסטיקה מופיע בדף המשחק באתר המנהלת (בדרך כלל רק סמוך למשחק)
export async function findLiveId(gameZoneUrl) {
  const html = await get(gameZoneUrl);
  return html.match(/segevstats\.com\/realtimestat[^"'\s]*game_id=(\d+)/)?.[1] || null;
}

export async function fetchLive(liveId) {
  const j = JSON.parse(await get(`${SEGEV}/get_team_score.php?game_id=${encodeURIComponent(liveId)}`));
  const b = j?.result?.boxscore;
  if (!j?.result?.success || !b?.gameInfo) return null;
  const gi = b.gameInfo;
  const players = (t) =>
    (t?.players || []).map((p) => ({
      dorsal: String(p.jerseyNumber),
      starter: !!p.starter,
      pts: Number(p.points) || 0,
      min: p.minutes || '0:00',
    }));
  const t = gi.currentQuarterTime || {};
  return {
    homeScore: Number(gi.homeScore) || 0,
    awayScore: Number(gi.awayScore) || 0,
    quarter: Number(gi.currentQuarter) || 0,
    // הזמן שנותר ברבע (השעון יורד; בסיום המשחק 0:00)
    secondsLeft: Number.isFinite(t.m) ? t.m * 60 + (Number(t.s) || 0) : null,
    clock: Number.isFinite(t.m) ? `${String(t.m).padStart(2, '0')}:${String(t.s || 0).padStart(2, '0')}` : null,
    finished: !!gi.gameFinished,
    started: (Number(gi.homeScore) || 0) + (Number(gi.awayScore) || 0) > 0 || Number(gi.currentQuarter) > 1,
    home: players(b.homeTeam),
    away: players(b.awayTeam),
  };
}

// בוקס סקור מלא של משחק ליגת העל (אחרי הסיום): הסטטיסטיקה לפי שחקן + השמות בעברית מרשימת הסגל של המשחק
export async function fetchGameBox(liveId) {
  const id = encodeURIComponent(liveId);
  const [score, info] = await Promise.all([
    get(`${SEGEV}/get_team_score.php?game_id=${id}`).then(JSON.parse),
    get(`${SEGEV}/get_team_action.php?game_id=${id}`).then(JSON.parse),
  ]);
  const b = score?.result?.boxscore;
  const gi = info?.result?.gameInfo;
  if (!score?.result?.success || !b?.gameInfo || !gi) return null;
  const n = (v) => Number(v) || 0;
  const side = (stats, roster) => {
    const names = new Map((roster?.players || []).map((p) => [String(p.id), `${p.firstNameLocal || ''} ${p.lastNameLocal || ''}`.trim()]));
    return {
      name: roster?.nameLocal || '',
      players: (stats?.players || []).map((p) => {
        const [m, s] = String(p.minutes || '0:00').split(':').map(Number);
        const sec = (m || 0) * 60 + (s || 0);
        return {
          name: names.get(String(p.playerId)) || `#${p.jerseyNumber}`,
          dorsal: String(p.jerseyNumber ?? ''),
          sec,
          min: Math.round(sec / 60),
          pts: n(p.points),
          reb: n(p.reb_d) + n(p.reb_o),
          ast: n(p.ast),
          stl: n(p.stl),
          blk: n(p.blk),
          tov: n(p.to),
          pir: n(p.rate),
          fgm3: n(p.fg_3m),
          fga3: n(p.fg_3m) + n(p.fg_3mis),
          starter: !!p.starter,
        };
      }),
    };
  };
  return {
    finished: !!b.gameInfo.gameFinished,
    homeScore: n(b.gameInfo.homeScore),
    awayScore: n(b.gameInfo.awayScore),
    home: side(b.homeTeam, gi.homeTeam),
    away: side(b.awayTeam, gi.awayTeam),
  };
}
