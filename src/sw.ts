import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

interface SWExtendableEvent extends Event {
  waitUntil(f: Promise<unknown>): void;
}

interface SWPushEvent extends SWExtendableEvent {
  data?: {
    json(): unknown;
    text(): string;
  } | null;
}

interface SWNotification {
  data?: { link?: string };
  close(): void;
}

interface SWNotificationEvent extends SWExtendableEvent {
  notification: SWNotification;
}

interface SWClient {
  url: string;
  focus(): Promise<SWClient>;
}

interface SWScope extends EventTarget {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  skipWaiting(): Promise<void>;
  location: Location;
  registration: ServiceWorkerRegistration;
  clients: {
    matchAll(opts?: { type?: string; includeUncontrolled?: boolean }): Promise<SWClient[]>;
    openWindow?(url: string): Promise<SWClient | null>;
  };
}

const sw = self as unknown as SWScope;

sw.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWScope).__WB_MANIFEST || []);

sw.addEventListener('push', (event) => {
  const pushEvent = event as SWPushEvent;
  let data: { title?: string; body?: string; link?: string; icon?: string } = {};
  try {
    data = (pushEvent.data?.json() as typeof data) || {};
  } catch {
    data = { body: pushEvent.data?.text() || '' };
  }

  const title = data.title || 'Store Notification';
  const options: NotificationOptions & { data?: { link: string } } = {
    body: data.body || '',
    icon: data.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { link: data.link || '/' },
  };

  pushEvent.waitUntil(sw.registration.showNotification(title, options));
});

sw.addEventListener('notificationclick', (event) => {
  const notifEvent = event as SWNotificationEvent;
  notifEvent.notification.close();
  const targetPath = notifEvent.notification.data?.link || '/';
  const targetUrl = new URL(targetPath, sw.location.origin).href;

  notifEvent.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          return client.focus();
        }
      }
      if (sw.clients.openWindow) {
        return sw.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
