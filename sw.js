// Service worker: lets Tickwise install to the home screen and open offline.
// List data itself is kept offline by data-store.js (last data seen + unsent changes, in localStorage);
// this file only caches the app's files so the page can load without a connection.
// Files are served as immutable for a year, so ANY change to styles.css or a .js file needs a new ?v= on every
// reference (index.html, this list, imports in the .js files), and VERSION here must match it. tests/asset-version.test.js checks this.
const VERSION = 'v184';
const CACHE = 'lists-' + VERSION;
const SIGNALR = 'https://cdnjs.cloudflare.com/ajax/libs/microsoft-signalr/8.0.7/signalr.min.js';

const APP_SHELL = [
  './',
  'index.html',
  'styles.css?v=184',
  'scripts/app.js?v=184',
  'scripts/translations.js?v=184',
  'scripts/list-types.js?v=184',
  'scripts/list-logic.js?v=184',
  'scripts/data-store.js?v=184',
  'scripts/account.js?v=184',
  'scripts/help-chat.js?v=184',
  'scripts/xlsx.js?v=184',
  'scripts/photos.js?v=184',
  'scripts/attachments.js?v=184',
  'scripts/loading-feedback.js?v=184',
  'scripts/notifications.js?v=184',
  'scripts/themes.js?v=184',
  'scripts/scroll-lock.js?v=184',
  'scripts/rich-text.js?v=184',
  'scripts/new-password.js?v=184',
  'manifest.webmanifest',
  'icons/icon-192.png?v=184',
  'icons/icon-512.png?v=184',
  'icons/apple-touch-icon.png?v=184',
  'icons/favicon-32.png?v=184',
  'icons/icon.svg?v=184',
  'icons/theme-ocean.svg?v=184',
  'icons/theme-indigo.svg?v=184',
  'icons/theme-sunset.svg?v=184',
  'icons/theme-plum.svg?v=184',
  'icons/theme-green.svg?v=184',
  'icons/theme-teal.svg?v=184',
  'icons/theme-rose.svg?v=184',
  'icons/theme-amber.svg?v=184',
  'icons/theme-slate.svg?v=184',
  'icons/theme-cocoa.svg?v=184',
  'icons/theme-berry.svg?v=184',
  'icons/theme-olive.svg?v=184',
  'icons/theme-navy.svg?v=184',
  'icons/theme-graphite.svg?v=184',
  'icons/theme-wine.svg?v=184',
  'icons/theme-forest.svg?v=184',
  'icons/theme-cobalt.svg?v=184',
  'icons/theme-lagoon.svg?v=184',
  'icons/theme-petrol.svg?v=184',
  'icons/theme-lavender.svg?v=184',
  'icons/theme-grape.svg?v=184',
  'icons/theme-orchid.svg?v=184',
  'icons/theme-pink.svg?v=184',
  'icons/theme-cherry.svg?v=184',
  'icons/theme-brick.svg?v=184',
  'icons/theme-pumpkin.svg?v=184',
  'icons/theme-mustard.svg?v=184',
  'icons/theme-leaf.svg?v=184',
  'icons/theme-sage.svg?v=184',
  'icons/theme-stone.svg?v=184',
];
const CDN = [SIGNALR];
const ROOT = new URL('./', self.location).pathname;
const APP_PAGES = [ROOT, ROOT + 'index.html'];

// ---- the page people see when Tickwise can't be reached (the same block is in sw.js and cloudflare/unavailable-page.js;
// tests/unavailable-page.test.js checks they match) ----
// It must work with nothing else loading, so its words, logo and styles are all inside. It asks every 20 seconds
// whether Tickwise is back, and then opens the page the person wanted.
const DOWN = [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530];   // 530: the computer it runs on is off or offline
const UNAVAILABLE_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Tickwise</title>
<style>
:root{--bg:#f6f4ee;--ink:#1f2a24;--soft:#5f6d64;--btn:#0275b1;color-scheme:light}
:root.dark{--bg:#121714;--ink:#eef3ef;--soft:#a3b1a8;--btn:#0275b1;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:32px 24px;
  background:var(--bg);color:var(--ink);font:500 17px/1.55 Nunito,Tajawal,system-ui,-apple-system,sans-serif;text-align:center}
main{max-width:340px;text-wrap:balance}
svg{width:88px;height:88px;border-radius:20px;box-shadow:0 8px 24px rgba(2,132,199,.25)}
h1{font-size:24px;line-height:1.3;font-weight:800;margin:26px 0 10px}
p{margin:0;color:var(--soft)}
button{margin:26px 0 18px;min-height:50px;padding:0 34px;border:0;border-radius:14px;background:var(--btn);color:#fff;font:inherit;font-weight:800;cursor:pointer}
button:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
button:disabled{opacity:.7}
.auto{font-size:14px}
</style>
</head>
<body>
<main>
<svg viewBox="0 0 512 512" aria-hidden="true"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#075985"/></linearGradient><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset=".55" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs><rect width="512" height="512" fill="url(#b)"/><path d="M256 84C170 84 114 150 114 226C114 274 138 308 170 336C184 348 192 362 192 380H320C320 362 328 348 342 336C374 308 398 274 398 226C398 150 342 84 256 84Z" fill="url(#g)"/><rect x="194" y="394" width="124" height="26" rx="13" fill="#fff"/><rect x="212" y="428" width="88" height="22" rx="11" fill="#bae6fd"/><g stroke="#fff" stroke-width="4"><circle cx="186" cy="176" r="18" fill="#ec4899"/><circle cx="186" cy="232" r="18" fill="#0891b2"/><circle cx="186" cy="288" r="18" fill="#0284c7"/></g><g fill="#fff"><rect x="218" y="165" width="132" height="22" rx="11"/><rect x="218" y="221" width="112" height="22" rx="11"/><rect x="218" y="277" width="96" height="22" rx="11"/></g></svg>
<h1 id="h">Tickwise is taking a short break</h1>
<p id="m">We can’t open it right now. Please try again in a few minutes.</p>
<button type="button" id="again">Try again</button>
<p class="auto" id="auto">Keep this page open and Tickwise will come back by itself.</p>
</main>
<script>
(function(){
  var lang, mode, $ = function(id){ return document.getElementById(id); };
  try { lang = localStorage.getItem('listsLang'); mode = localStorage.getItem('listsMode'); } catch (e) {}
  if (!lang) lang = (navigator.language || '').toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en';
  if (mode === 'dark' || (mode !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.className = 'dark';
  if (lang === 'ar') {
    document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl';
    document.title = 'تيك وايز';
    $('h').textContent = 'تيك وايز في استراحة قصيرة';
    $('m').textContent = 'لا يمكننا فتحه الآن. يُرجى المحاولة مرة أخرى بعد بضع دقائق.';
    $('again').textContent = 'حاول مرة أخرى';
    $('auto').textContent = 'اترك هذه الصفحة مفتوحة وسيعود تيك وايز تلقائيًا.';
  }
  $('again').onclick = function(){ this.disabled = true; location.reload(); };
  setInterval(function(){
    fetch('/healthz', { cache: 'no-store' }).then(function(r){ if (r.ok) location.reload(); }).catch(function(){});
  }, 20000);
})();
</script>
</body>
</html>`;
const unavailablePage = () => new Response(UNAVAILABLE_PAGE, { status: 503, headers: {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '120', 'X-Frame-Options': 'DENY' } });
// ---- end of the unavailable page ----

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
      try { const res = await fresh; return DOWN.includes(res.status) ? unavailablePage() : res; } catch (e) { return Response.error(); }
    })());
    return;
  }

  // Other pages (about/, terms/, new-password/, admin/): network first, as before. Only the app itself is kept as the
  // offline page, so admin/ is never served from the cache (see PR 27).
  if (req.mode === 'navigate' && sameOrigin) {
    event.respondWith((async () => {
      try { const res = await fetch(req); return DOWN.includes(res.status) ? unavailablePage() : res; }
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
