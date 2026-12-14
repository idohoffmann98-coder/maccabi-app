// דף בדיקה זמני: טיימר מנוחה של 90 שניות. השרת שולח התראת פוש בסוף, גם כשהדף סגור.
// משתמש ב-Service Worker נפרד (/rest-sw.js) כדי שההרשמה לא תתערבב עם התראות המשחקים של האפליקציה.
const $ = (id) => document.getElementById(id);
const time = (d) => new Date(d).toLocaleTimeString('he-IL', { hour12: false });
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let reg = null;
let sub = null;
let timer = null;

function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function init() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    $('status').textContent = 'הדפדפן לא תומך בהתראות. באייפון: שתף ← הוסף למסך הבית, ופתח משם.';
    $('enable').disabled = true;
    return;
  }
  reg = await navigator.serviceWorker.register('/rest-sw.js', { scope: '/rest-test' });
  await navigator.serviceWorker.ready;
  sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') ready();
  else $('status').textContent = 'לחץ "אפשר התראות" כדי להתחיל';
}

function ready() {
  $('status').textContent = '✅ התראות פעילות';
  $('enable').style.display = 'none';
  $('start').disabled = false;
}

$('enable').addEventListener('click', async () => {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { $('status').textContent = 'ההרשאה לא ניתנה'; return; }
    const { publicKey } = await fetch('/api/push/key').then((r) => r.json());
    sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) }));
    ready();
  } catch (e) {
    $('status').textContent = `שגיאה: ${e.message}`;
  }
});

$('start').addEventListener('click', async () => {
  $('start').disabled = true;
  $('ended').textContent = '';
  try {
    const r = await fetch('/api/rest-test/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    $('started').textContent = `ההתחלה נשלחה ב-${time(j.startedAt)} · ההתראה אמורה לצאת ב-${time(j.sendAt)}`;
    const end = Date.now() + (new Date(j.sendAt) - new Date(j.startedAt));
    clearInterval(timer);
    const tick = () => {
      const left = end - Date.now();
      $('count').textContent = fmt(left);
      if (left <= 0) {
        clearInterval(timer);
        $('ended').textContent = `הספירה בדף הסתיימה ב-${time(Date.now())}`;
        $('start').disabled = false;
      }
    };
    tick();
    timer = setInterval(tick, 250);
  } catch (e) {
    $('started').textContent = `שגיאה: ${e.message}`;
    $('start').disabled = false;
  }
});

init().catch((e) => { $('status').textContent = `שגיאה: ${e.message}`; });
