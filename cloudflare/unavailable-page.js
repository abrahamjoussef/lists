// A small Cloudflare Worker that stands in front of tickwise.incodiya.com. When Tickwise can't be reached (the computer
// it runs on is off, restarting or without internet), Cloudflare would show its own technical "Error 1033" page;
// this shows a friendly Tickwise page instead, in English or Arabic. Everything else passes through untouched.
// It runs at Cloudflare, not on our server, because our server is what's down. How to set it up: cloudflare/README.md.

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

// Only pages a person opens get the friendly page: the app's own requests and live updates keep their real answer,
// which the app already understands (it shows its Offline pill and keeps unsent changes on the phone).
const opensPage = req => req.method === 'GET' && !req.headers.get('Upgrade')
  && (req.headers.get('Sec-Fetch-Mode') === 'navigate' || (req.headers.get('Accept') || '').includes('text/html'));

export default {
  async fetch(req) {
    if (!opensPage(req)) return fetch(req);
    try {
      const res = await fetch(req);
      return DOWN.includes(res.status) ? unavailablePage() : res;
    } catch (e) { return unavailablePage(); }
  },
};
