// יומן אירועים: מה השרת עשה ומתי (התראות שנשלחו, סגל שנקלט, עדכונים, שגיאות).
// נשמר במסד הנתונים (ראו store.js), כך שהוא שורד הפעלה מחדש של השרת.
// מוצג ב-/api/status – בלי פרטים רגישים (רק מזהי משחקים, מספרים והודעות).
import { load, save } from './store.js';

const MAX = 150;

export function logEvent(type, text, data = undefined) {
  const list = load('events', []);
  list.push({ at: new Date().toISOString(), type, text, ...(data ? { data } : {}) });
  save('events', list.slice(-MAX));
  console.log(`[event] ${type}: ${text}`);
}

export const recentEvents = (n = 60) => load('events', []).slice(-n).reverse();

// רושם רק כשמצב חוזר משתנה (למשל "הסגל עוד ריק" לא נרשם בכל 5 דקות, רק בפעם הראשונה ובשינוי)
const lastState = new Map();
export function logOnChange(key, state, type, text, data) {
  if (lastState.get(key) === state) return;
  lastState.set(key, state);
  logEvent(type, text, data);
}
