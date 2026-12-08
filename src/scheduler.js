// המתזמן: רץ כל 15 שניות ומחליט מה לעשות לפי לוח המשחקים המאוחד (יורוליג + ליגת העל + גביעים).
//  • לפני משחק (3 שעות לפני): בדיקת פצועים (כולל עדכוני המועדון), מפגשי עבר ושחקנים חמים
//  • בתחילת משחק: פוש "המשחק מתחיל" (בכל המפעלים)
//  • במהלך משחק יורוליג: בדיקה קלה של התוצאה (כל 4 דק', ומהרבע הרביעי כל 30 שנ')
//    כדי לזהות סיום מותח – 5 דקות אחרונות והפרש קטן מ-10
//  • אחרי המשחק: עדכון מלא של כל הנתונים
import { config } from './config.js';
import { load, save } from './store.js';
import * as el from './euroleague.js';
import { buildPreview, findGame, fullRefresh, ilState, nextGame, previews, state, refreshClub, refreshIsrael, refreshStandings, updateLineup } from './data.js';
import { sendPush } from './push.js';
import { fetchLive, findLiveId } from './live-il.js';
import { logEvent, logOnChange } from './events.js';

const MIN = 60 * 1000;
const TEAM = config.teamCode;
const notified = () => load('notified', {});
const mark = (id, kind) => {
  const n = notified();
  n[id] = { ...(n[id] || {}), [kind]: new Date().toISOString() };
  save('notified', n);
};

let lastFull = 0;
let lastPoll = 0;
let liveQuarter = 0;
let lastLineup = 0;
let lastLiveLookup = 0;
let lastFinishCheck = 0;
let lastStandings = Date.now();
const liveIds = () => load('liveIds', {});
const startersFound = new Set();
let busy = false;

const secsLeft = (t) => {
  if (!t) return null;
  const [m, s] = String(t).split(':').map(Number);
  return m * 60 + (s || 0);
};

// סיום מותח (משותף ליורוליג ולליגת העל): רבע 4 עם 5 דקות או פחות, או הארכה, והפרש קטן מ-10. פעם אחת למשחק.
async function checkClutch(g, { quarter, secondsLeft, clock, us, them }) {
  const clutch = quarter >= 5 || (quarter === 4 && secondsLeft !== null && secondsLeft <= 300);
  if (!clutch || Math.abs(us - them) >= 10 || notified()[g.id]?.close) return;
  const opp = g.isHome ? g.away : g.home;
  await sendPush('close', {
    title: '😱 סיום מותח!',
    body: `${quarter >= 5 ? 'הארכה' : `${clock} לסיום`} – מכבי ${us}, ${opp.nameHe} ${them}. כדאי להדליק את הטלוויזיה!`,
    url: `/#/game/${g.id}`,
    tag: `close-${g.id}`,
  });
  mark(g.id, 'close');
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const now = Date.now();

    // עדכון שגרתי פעם ב-12 שעות (לוח המשחקים, פציעות וכו')
    if (now - lastFull > 12 * 60 * MIN) {
      await fullRefresh('שגרתי');
      lastFull = now;
    }

    // עדכון קל של הטבלאות כל שעתיים (משחקים של קבוצות אחרות)
    if (now - lastFull > 2 * 60 * MIN && now - lastStandings > 2 * 60 * MIN) {
      lastStandings = now;
      await refreshStandings().catch((e) => console.warn('[scheduler] standings', e.message));
    }

    const g = nextGame();
    if (!g) return;
    const tip = new Date(g.date).getTime();
    const previewAt = tip - config.previewHoursBefore * 60 * MIN;

    // לפני משחק: תצוגה מקדימה + בדיקת פצועים
    const pv = previews()[g.id];
    if (!pv || (now >= previewAt && new Date(pv.builtAt).getTime() < previewAt)) {
      await buildPreview(g);
    }

    // הסגל למשחק והחמישייה הפותחת: מ-90 דקות לפני ועד 20 דקות אחרי הפתיחה, כל 5 דקות (עד שהחמישייה ידועה)
    if (g.comp === 'euroleague' && !startersFound.has(g.id) && now >= tip - 90 * MIN && now <= tip + 20 * MIN && now - lastLineup >= 5 * MIN) {
      lastLineup = now;
      if (await updateLineup(g)) startersFound.add(g.id);
    }

    if (g.id.startsWith('il') && !g.timeTBD && g.url && !liveIds()[g.id] && now >= tip - 30 * MIN && now <= tip + 180 * MIN && now - lastLiveLookup >= 5 * MIN) {
      lastLiveLookup = now;
      try {
        const id = await findLiveId(g.url);
        if (id) {
          save('liveIds', { ...liveIds(), [g.id]: id });
          logEvent('live', `${g.id}: נמצא מזהה לתוצאה חיה (${id})`);
        } else {
          logOnChange(`liveid:${g.id}`, 'none', 'live', `${g.id}: עדיין אין קישור לתוצאה חיה בדף המשחק`);
        }
      } catch (e) {
        console.warn('[scheduler] חיפוש מזהה חי נכשל', e.message);
      }
    }

    if (g.timeTBD || now < tip - 2 * MIN) return;

    // פוש על תחילת משחק
    if (!notified()[g.id]?.start && now < tip + 30 * MIN) {
      const opp = g.isHome ? g.away : g.home;
      await sendPush('start', {
        title: `🏀 המשחק מתחיל! (${g.compHe})`,
        body: `מכבי תל אביב ${g.isHome ? 'נגד' : 'בחוץ מול'} ${opp.nameHe} – יאללה מכבי! 💛💙`,
        url: `/#/game/${g.id}`,
        tag: `start-${g.id}`,
      });
      mark(g.id, 'start');
    }

    const elapsed = now - tip;

    // ---- משחק שאינו יורוליג ----
    if (g.comp !== 'euroleague') {
      // ליגת העל עם תוצאה חיה: אותה בדיקה כמו ביורוליג (כל 4 דק', ומהרבע הרביעי כל 30 שנ')
      const liveId = liveIds()[g.id];
      let finishedLive = false;
      if (liveId) {
        const late = elapsed > 75 * MIN || liveQuarter >= 4;
        if (now - lastPoll < (late ? 30 * 1000 : 4 * MIN)) return;
        lastPoll = now;
        let cur = null;
        try {
          cur = await fetchLive(liveId);
        } catch (e) {
          console.warn('[scheduler] תוצאה חיה נכשלה', e.message);
        }
        if (cur && !cur.finished) {
          liveQuarter = cur.quarter;
          if (cur.started) {
            await checkClutch(g, {
              quarter: cur.quarter,
              secondsLeft: cur.secondsLeft,
              clock: cur.clock,
              us: g.isHome ? cur.homeScore : cur.awayScore,
              them: g.isHome ? cur.awayScore : cur.homeScore,
            });
          }
          return;
        }
        finishedLive = !!cur?.finished;
      }
      // בלי תוצאה חיה (גביע, הכנה, או שלא נמצא מזהה): בודקים אם התוצאה פורסמה מ-2 שעות אחרי הפתיחה.
      // אם המערכת החיה כבר סימנה סיום – בודקים מיד, ואחר כך כל 5 דקות.
      if (finishedLive) {
        if (now - lastFinishCheck < 5 * MIN) return;
        lastFinishCheck = now;
      } else {
        if (elapsed < 120 * MIN || now - lastPoll < 10 * MIN) return;
        lastPoll = now;
      }
      await (g.id.startsWith('il') ? refreshIsrael() : refreshClub());
      const updated = findGame(g.id);
      if (updated?.status === 'result') {
        logEvent('game', `${g.id}: המשחק הסתיים – מעדכן נתונים`);
        await fullRefresh('אחרי משחק');
        lastFull = now;
        liveQuarter = 0;
        const nxt = nextGame();
        if (nxt) await buildPreview(nxt);
      }
      return;
    }

    // ---- משחק יורוליג: בדיקה קלה של התוצאה (לא "זמן אמת" מלא) ----
    const lateGame = elapsed > 75 * MIN || liveQuarter >= 4;
    if (now - lastPoll < (lateGame ? 30 * 1000 : 4 * MIN)) return;
    lastPoll = now;

    const cur = await el.fetchGame(state().season, g.raw.code);
    liveQuarter = Number(cur.quarter) || 0;

    if (cur.status === 'result') {
      logEvent('game', `${g.id}: המשחק הסתיים ${cur.home.score}-${cur.away.score} – מעדכן נתונים`);
      await fullRefresh('אחרי משחק');
      lastFull = now;
      liveQuarter = 0;
      const nxt = nextGame();
      if (nxt) await buildPreview(nxt);
      return;
    }

    // סיום מותח
    if (el.isLive(cur)) {
      await checkClutch(g, {
        quarter: liveQuarter,
        secondsLeft: secsLeft(cur.remainingTime),
        clock: cur.remainingTime,
        us: cur.home.code === TEAM ? cur.home.score : cur.away.score,
        them: cur.home.code === TEAM ? cur.away.score : cur.home.score,
      });
    }

    // ביטחון: אם המשחק "נתקע" יותר מ-4 שעות, עדכון מלא כל חצי שעה
    if (elapsed > 4 * 60 * MIN && now - lastFull > 30 * MIN) {
      await fullRefresh('משחק לא נסגר');
      lastFull = now;
    }
  } catch (e) {
    console.error('[scheduler] error', e.message);
    logOnChange('tick-error', e.message, 'error', `שגיאה במתזמן: ${e.message}`);
  } finally {
    busy = false;
  }
}

export function startScheduler() {
  const s = state();
  if (s.updatedAt && ilState().updatedAt) lastFull = Math.min(new Date(s.updatedAt).getTime(), new Date(ilState().updatedAt).getTime());
  tick();
  setInterval(tick, 15 * 1000);
}
