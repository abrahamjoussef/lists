// Service worker: lets Tickwise install to the home screen and open offline.
// List data itself is kept offline by data-store.js (last data seen + unsent changes, in localStorage);
// this file only caches the app's files so the page can load without a connection.
// Files are served as immutable for a year, so ANY change to styles.css or a .js file needs a new ?v= on every
// reference (index.html, this list, imports in the .js files), and VERSION here must match it. tests/asset-version.test.js checks this.
const VERSION = 'v181';
const CACHE = 'lists-' + VERSION;
const SIGNALR = 'https://cdnjs.cloudflare.com/ajax/libs/microsoft-signalr/8.0.7/signalr.min.js';

const APP_SHELL = [
  './',
  'index.html',
  'styles.css?v=181',
  'scripts/app.js?v=181',
  'scripts/translations.js?v=181',
  'scripts/list-types.js?v=181',
  'scripts/list-logic.js?v=181',
  'scripts/data-store.js?v=181',
  'scripts/account.js?v=181',
  'scripts/help-chat.js?v=181',
  'scripts/xlsx.js?v=181',
  'scripts/photos.js?v=181',
  'scripts/attachments.js?v=181',
  'scripts/loading-feedback.js?v=181',
  'scripts/notifications.js?v=181',
  'scripts/themes.js?v=181',
  'scripts/scroll-lock.js?v=181',
  'scripts/rich-text.js?v=181',
  'scripts/new-password.js?v=181',
  'manifest.webmanifest',
  'icons/icon-192.png?v=181',
  'icons/icon-512.png?v=181',
  'icons/apple-touch-icon.png?v=181',
  'icons/favicon-32.png?v=181',
  'icons/icon.svg?v=181',
  'icons/theme-ocean.svg?v=181',
  'icons/theme-indigo.svg?v=181',
  'icons/theme-sunset.svg?v=181',
  'icons/theme-plum.svg?v=181',
  'icons/theme-green.svg?v=181',
  'icons/theme-teal.svg?v=181',
  'icons/theme-rose.svg?v=181',
  'icons/theme-amber.svg?v=181',
  'icons/theme-slate.svg?v=181',
  'icons/theme-cocoa.svg?v=181',
  'icons/theme-berry.svg?v=181',
  'icons/theme-olive.svg?v=181',
  'icons/theme-navy.svg?v=181',
  'icons/theme-graphite.svg?v=181',
  'icons/theme-wine.svg?v=181',
  'icons/theme-forest.svg?v=181',
  'icons/theme-cobalt.svg?v=181',
  'icons/theme-lagoon.svg?v=181',
  'icons/theme-petrol.svg?v=181',
  'icons/theme-lavender.svg?v=181',
  'icons/theme-grape.svg?v=181',
  'icons/theme-orchid.svg?v=181',
  'icons/theme-pink.svg?v=181',
  'icons/theme-cherry.svg?v=181',
  'icons/theme-brick.svg?v=181',
  'icons/theme-pumpkin.svg?v=181',
  'icons/theme-mustard.svg?v=181',
  'icons/theme-leaf.svg?v=181',
  'icons/theme-sage.svg?v=181',
  'icons/theme-stone.svg?v=181',
];
const CDN = [SIGNALR];
const ROOT = new URL('./', self.location).pathname;
const APP_PAGES = [ROOT, ROOT + 'index.html'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP_SHELL);
    // never keep a half-made app page (one without its words) as the copy that opens on the phone
    const page = await cache.match('index.html');
    if (!page || !wholePage(await page.text())) { await cache.delete('index.html'); throw new Error('app page without its texts'); }
    // CDN files are cached on a best-effort basis so a flaky network can't block install
    await Promise.all(CDN.map(u => cache.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lists-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isFont = url => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
const isVersionedLib = url => url.href === SIGNALR;

// The server fills the app page's words into <script id="texts">. During a deploy the old server can still answer
// with the bare template (empty texts), or with the new page filled with its old words (new labels missing), which
// would show key names like "payTitle". Such a page is never kept.
function wholePage(html){
  const m = /id="texts">(\{[\s\S]*?\})<\/script>/.exec(html);
  if (!m) return false;
  let en;
  try { en = JSON.parse(m[1]).en; } catch (e) { return false; }
  if (!en) return false;
  for (const k of html.matchAll(/data-i18n(?:-ph|-aria)?="([^"]+)"/g)) if (en[k[1]] == null) return false;
  return true;
}
async function keepIfWhole(cache, res){
  if (wholePage(await res.clone().text())) await cache.put('index.html', res);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // The app itself (/ and /index.html, with any ?invite=): open the copy kept on this phone AT ONCE
  // and fetch a fresh one in the background for next time. The server runs on Azure's free plan and sleeps when
  // idle, so waiting for it first meant a blank white page for 10+ seconds. The app then shows what this phone
  // kept and its "server is waking up" pill (loading-feedback.js) while the server wakes. A new release still arrives:
  // the browser checks sw.js on every open, installs the new version and the page switches to it as soon as
  // nobody is typing or in a pop-up (index.html).
  if (req.mode === 'navigate' && sameOrigin && APP_PAGES.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const fresh = fetch(req).then(res => {
        if (res.ok && !res.redirected) return keepIfWhole(cache, res.clone()).then(() => res);
        return res;
      });
      const hit = await cache.match('index.html');
      if (hit) { event.waitUntil(fresh.catch(() => {})); return hit; }
      try { return await fresh; } catch (e) { return Response.error(); }
    })());
    return;
  }

  // Other pages (about/, terms/, new-password/, admin/): network first, as before. Only the app itself is kept as the
  // offline page, so admin/ is never served from the cache (see PR 27).
  if (req.mode === 'navigate' && sameOrigin) {
    event.respondWith((async () => {
      try { return await fetch(req); }
      catch (e) { return (await caches.match('index.html')) || Response.error(); }
    })());
    return;
  }

  // The server's data and live updates are never cached here (data-store.js keeps its own copy)
  if (sameOrigin && (url.pathname.includes('/api/') || url.pathname.includes('/hub'))) return;

  // Library files are versioned in the URL, so the cached copy is always right
  if (isVersionedLib(url)) { event.respondWith(cacheFirst(req)); return; }

  // App files and fonts: answer from the cache at once, refresh it in the background
  // (skip video and the about/ pages, which aren't needed offline)
  if ((sameOrigin && !url.pathname.includes('/about/') && !/\.(mp4|webm)$/.test(url.pathname)) || isFont(url)) {
    event.respondWith(staleWhileRevalidate(req, event));
  }
  // Everything else goes straight to the network as usual
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const update = fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
    return res;
  });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

// ---- phone notifications (server/Push/WebPush.cs sends {title, body, tag, url}) ----
self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(d.title || 'Tickwise', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag,
    icon: 'icons/icon-192.png', data: { url: d.url || './' },
  }));
});

// Tapping one opens that list: in the app if it is already open, else in a new window
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope);
  event.waitUntil((async () => {
    const scope = new URL(self.registration.scope).pathname;
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (new URL(c.url).pathname.startsWith(scope)) {
        await c.focus().catch(() => {});
        c.postMessage({ open: url.searchParams.get('open') || '' });
        return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});
