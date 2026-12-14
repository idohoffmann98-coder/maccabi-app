// Service Worker של דף הבדיקה /rest-test.html בלבד: מציג את התראת "המנוחה נגמרה".
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { data = { title: 'טיימר', body: e.data?.text() }; }
  e.waitUntil(
    self.registration.showNotification(data.title || 'טיימר', {
      body: data.body,
      tag: data.tag,
      icon: '/icons/icon-192.png',
      dir: 'rtl',
      lang: 'he',
      requireInteraction: false,
      data: { url: data.url || '/rest-test.html' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data?.url || '/rest-test.html'));
});
