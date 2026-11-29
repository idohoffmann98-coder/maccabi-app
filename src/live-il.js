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
