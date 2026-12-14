// דף בדיקה זמני: מציג מתי הדף נטען (או הוצג שוב), כדי לראות שהקיצור חזר אליו.
const show = (how) => {
  document.getElementById('loaded').textContent = `${how}: ${new Date().toLocaleTimeString('he-IL')}`;
};
show('הדף נטען');
window.addEventListener('pageshow', (e) => { if (e.persisted) show('חזרנו לדף'); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') show('חזרנו לדף'); });
