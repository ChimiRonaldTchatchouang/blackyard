/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { clientsClaim } from 'workbox-core';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// Toute l'application est mise en cache : elle s'ouvre sans Internet
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
try {
  registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
} catch { /* index.html absent du précache en développement */ }
self.skipWaiting();
clientsClaim();

// Notifications push du gérant (optionnel)
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? { title: 'Black Yard', body: 'Nouvelle alerte' };
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, tag: data.tag, icon: './icon-192.png', badge: './icon-192.png'
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return (all[0] as WindowClient).focus();
    return self.clients.openWindow('./');
  })());
});
