/* TravelAI Service Worker for Optional Web Push Notifications (Stage 8.12.8) */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'TravelAI Update',
    body: 'You have a new travel notification.',
    url: '/dashboard'
  };
  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch {
    // Fallback to default privacy-safe text
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'TravelAI Update', {
      body: payload.body || 'Open TravelAI to view details.',
      tag: payload.notificationId || 'travelai-notification',
      data: { url: payload.url || '/dashboard' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});
