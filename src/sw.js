// Filled in by precache.mjs: every built file, and a name that changes with them.
const CACHE_NAME = '__NAME__';
const FILES = __FILES__;
const PAGES = ['/', '/script', '/shoot', '/team'];
addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => skipWaiting()),
  ),
);
addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const cacheName of await caches.keys())
        if (cacheName !== CACHE_NAME) await caches.delete(cacheName);
      await clients.claim();
    })(),
  ),
);

// /t/<token>/script shows the same page as /script; only the manifest link differs.
const pageFor = (path) => {
  const teamPath = /^\/t\/[a-z0-9]+\/?(.*)$/.exec(path);
  const plainPath = teamPath ? '/' + teamPath[1] : path;
  return PAGES.includes(plainPath) ? plainPath : '/';
};
addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const isPage = request.mode === 'navigate' || request.headers.get('x-barba');
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const savedFile = await cache.match(isPage ? pageFor(url.pathname) : url.pathname);
      // A copy without the stored address, or Barba would take /script for the page's URL and lose ?id=.
      const cachedResponse =
        savedFile && (isPage ? new Response(savedFile.body, { headers: savedFile.headers }) : savedFile);
      // Moving between pages is instant and works offline; a full load asks the network first.
      if (cachedResponse && request.mode !== 'navigate') return cachedResponse;
      try {
        return await fetch(request, request.mode === 'navigate' ? {} : undefined);
      } catch (error) {
        if (cachedResponse) return cachedResponse;
        throw error;
      }
    })(),
  );
});
addEventListener('push', (event) => {
  let notification = {};
  try {
    notification = event.data.json();
  } catch {}
  event.waitUntil(
    registration.showNotification(notification.title || 'TechRoute', {
      body: notification.body || '',
      tag: notification.tag,
      icon: '/icon-192.png',
      lang: 'ar',
      dir: 'rtl',
      data: { url: notification.url || '/' },
    }),
  );
});
addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', location.origin);
  if (target.origin !== location.origin) return;
  event.waitUntil(
    (async () => {
      const teamPrefix = (path) => /^\/t\/[a-z0-9]+/.exec(path)?.[0] || '';
      const openWindow = (await clients.matchAll({ type: 'window' })).find(
        (client) => teamPrefix(new URL(client.url).pathname) === teamPrefix(target.pathname),
      );
      if (openWindow) {
        try {
          await openWindow.focus();
          await openWindow.navigate(target.href);
          return;
        } catch {}
      }
      await clients.openWindow(target.href);
    })(),
  );
});
