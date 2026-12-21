self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('push', e => {
    let d = {};
    try { d = e.data.json(); } catch (_) {}
    e.waitUntil(self.registration.showNotification(d.title || '톡', { body: d.body || '새 메시지가 왔어요', icon: 'icon.png', tag: 'talk' }));
});
self.addEventListener('notificationclick', e => {
    e.notification.close();
    e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
        for (const c of l) if ('focus' in c) return c.focus();
        return clients.openWindow('./');
    }));
});
