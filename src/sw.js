// Filled in by precache.mjs: every built file, and a name that changes with them.
const SHELL = '__NAME__', FILES = __FILES__, PAGES = ['/', '/script', '/shoot', '/team'];
addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
  await clients.claim();
})()));
// /t/<token>/script shows the same page as /script; only the manifest link differs.
const page = p => { const t = /^\/t\/[a-z0-9]+\/?(.*)$/.exec(p); const q = t ? '/' + t[1] : p; return PAGES.includes(q) ? q : '/'; };
addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const html = r.mode === 'navigate' || r.headers.get('x-barba');
  e.respondWith((async () => {
    const c = await caches.open(SHELL), saved = await c.match(html ? page(u.pathname) : u.pathname);
    // A copy without the stored address, or Barba would take /script for the page's URL and lose ?id=.
    const hit = saved && (html ? new Response(saved.body, { headers: saved.headers }) : saved);
    // Moving between pages is instant and works offline; a full load asks the network first.
    if (hit && r.mode !== 'navigate') return hit;
    try { return await fetch(r, r.mode === 'navigate' ? {} : undefined); } catch (err) { if (hit) return hit; throw err; }
  })());
});
addEventListener('push', e => {
  let n = {}; try { n = e.data.json(); } catch {}
  e.waitUntil(registration.showNotification(n.title || 'TechRoute', { body: n.body || '', tag: n.tag, icon: '/icon-192.png', lang: 'ar', dir: 'rtl', data: { url: n.url || '/' } }));
});
addEventListener('notificationclick', e => {
  e.notification.close(); const to = new URL(e.notification.data?.url || '/', location.origin); if (to.origin !== location.origin) return;
  e.waitUntil((async () => {
    const side = p => /^\/t\/[a-z0-9]+/.exec(p)?.[0] || '';
    const open = (await clients.matchAll({ type: 'window' })).find(c => side(new URL(c.url).pathname) === side(to.pathname));
    if (open) { try { await open.focus(); await open.navigate(to.href); return; } catch {} }
    await clients.openWindow(to.href);
  })());
});
