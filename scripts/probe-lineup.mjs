// כלי בדיקה: עוקב אחרי משחקי יורוליג ורושם מתי ה-API מפרסם סגל וחמישייה פותחת.
// הרצה: node scripts/probe-lineup.mjs <season> <gameCode,gameCode,...> <minutes> [intervalSeconds]
// דוגמה:  node scripts/probe-lineup.mjs E2026 155,152,151 120 120
// בכל בדיקה מודפסת שורה רק אם משהו השתנה (סטטוס, רבע, מספר שחקנים, שחקנים בלי סטטיסטיקה, חמישייה).
const [season = 'E2026', codesArg = '', minutes = '120', intervalSec = '120'] = process.argv.slice(2);
const codes = codesArg.split(',').filter(Boolean);
if (!codes.length) {
  console.error('שימוש: node scripts/probe-lineup.mjs <season> <codes> <minutes> [intervalSeconds]');
  process.exit(1);
}
const BASE = `https://feeds.incrowdsports.com/provider/euroleague-feeds/v2/competitions/E/seasons/${season}`;
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const last = new Map();
async function probe(code) {
  let line;
  try {
    const g = (await get(`${BASE}/games/${code}`)).data;
    const st = await get(`${BASE}/games/${code}/stats`);
    const side = (s) => {
      const ps = s?.players || [];
      return `${ps.length} שחקנים (${ps.filter((p) => !p.stats).length} בלי stats, ${ps.filter((p) => p.stats?.startFive).length} בחמישייה)`;
    };
    line = `${g.home.code}-${g.away.code} | פתיחה ${g.date.slice(11, 16)}Z | ${g.status} רבע ${g.quarter ?? '-'} ${g.remainingTime ?? ''} | בית: ${side(st.local)} | חוץ: ${side(st.road)}`;
  } catch (e) {
    line = `שגיאה: ${e.message}`;
  }
  if (last.get(code) !== line) {
    last.set(code, line);
    console.log(`${new Date().toISOString().slice(11, 19)}Z  משחק ${code}: ${line}`);
  }
}

const end = Date.now() + Number(minutes) * 60000;
console.log(`עוקב אחרי ${codes.join(', ')} למשך ${minutes} דקות, כל ${intervalSec} שניות`);
while (Date.now() < end) {
  await Promise.all(codes.map(probe));
  await new Promise((r) => setTimeout(r, Number(intervalSec) * 1000));
}
console.log('סיום מעקב');
