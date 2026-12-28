// Builds the slide images: node tools/slides/render-slides.js   (after take-screenshots.js en and take-screenshots.js ar)
// Writes about/slides/slide-NN.jpg (English) and about/slides/ar/slide-NN.jpg (Arabic), 1600x900.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, offlineAssets } from '../demo-video/app-harness.js';
import { SLIDES } from './slide-content.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
// The Tickwise logo, shown on the title and closing slides
const LOGO = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'icons/icon.svg')).toString('base64');
const brand = lang => `<div class="brandmark"><img src="${LOGO}" alt="">${lang === 'ar' ? 'تيك وايز' : 'Tickwise'}</div>`;
const tests = JSON.parse(fs.readFileSync(path.join(here, 'test-counts.json'), 'utf8'));

const ICONS = {
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M16 14.2a5 5 0 0 1 6 4.8"/>',
  note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  list: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5L16 16"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  wallet: '<path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5.5A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20h14a1.5 1.5 0 0 0 1.5-1.5V15"/><path d="M3 6.5A2.5 2.5 0 0 0 5.5 9H20a1 1 0 0 1 1 1v5h-4a2 2 0 0 1 0-4h4"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><rect x="7" y="6.5" width="10" height="4.5" rx="1.2"/><path d="M8 17h2.5M13.5 17H16"/>',
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/>',
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function shotUrl(lang, name){
  const [l, n] = name.includes(':') ? name.split(':') : [lang, name];
  return pathToFileURL(path.join(here, 'shots', l, n + '.png')).href;
}
const phones = (lang, list, dark) => `<div class="phones${dark ? ' dark' : ''} n${list.length}">${list.map(n => `<div class="ph"><img src="${shotUrl(lang, n)}"></div>`).join('')}</div>`;

function slide(s, lang){
  const d = s[lang];
  const shots = s.shots ? (Array.isArray(s.shots) ? s.shots : s.shots[lang]) : [];
  const head = `<div class="kicker">${esc(d.kicker)}</div><h2>${esc(d.h)}</h2>`;
  switch (s.kind){
    case 'title': return `<section class="slide title"><div class="col"><img class="titlelogo" src="${LOGO}" alt=""><div class="kicker amber">${esc(d.kicker)}</div><h1>${esc(d.h)}</h1><p class="lead">${esc(d.p)}</p><div class="pills">${d.pills.map(x => `<span>${esc(x)}</span>`).join('')}</div></div>${phones(lang, shots, true)}</section>`;
    case 'cards': return `<section class="slide">${head}<div class="cards c${s.cols}">${d.cards.map(([i, t, x]) => `<div class="card">${icon(i)}<div><h3>${esc(t)}</h3><p>${esc(x)}</p></div></div>`).join('')}</div></section>`;
    case 'solution': return `<section class="slide split"><div class="col">${head}<p class="lead">${esc(d.p)}</p><ul>${d.bullets.map(b => `<li>${md(b)}</li>`).join('')}</ul></div>${phones(lang, shots)}</section>`;
    case 'features': return `<section class="slide">${head}<div class="cards c4 small">${d.cards.map(([i, t, x]) => `<div class="card col1">${icon(i)}<h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div></section>`;
    case 'built': return `<section class="slide">${head}<div class="flow">${d.boxes.map(([i, t, x], k) => `${k ? '<div class="arrow"></div>' : ''}<div class="box">${icon(i)}<h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div><div class="notes3">${d.notes.map(([i, t, x]) => `<div class="nt">${icon(i)}<p><b>${esc(t)}</b> ${esc(x)}</p></div>`).join('')}</div></section>`;
    case 'quality': { const n = [tests.total, tests.passed, tests.failed]; const f = v => lang === 'ar' ? v.toLocaleString('ar-EG') : String(v);
      return `<section class="slide">${head}<div class="stats">${n.map((v, k) => `<div class="stat${k === 1 ? ' green' : ''}"><b>${f(v)}</b><span>${esc(d.labels[k])}</span></div>`).join('')}</div><p class="lead narrow">${esc(d.p)}</p></section>`; }
    case 'part': return `<section class="slide part"><div class="kicker light">${esc(d.kicker)}</div><h1>${esc(d.h)}</h1><p class="lead">${esc(d.p)}</p></section>`;
    case 'step': return `<section class="slide split step"><div class="col">${head}<ol>${d.ol.map(x => `<li>${md(x)}</li>`).join('')}</ol><div class="tip">${md(d.note)}</div></div>${phones(lang, shots)}</section>`;
    case 'faq': return `<section class="slide">${head}<div class="cards c3 faq">${d.cards.map(([t, x]) => `<div class="card col1"><h3>${esc(t)}</h3><p>${md(x)}</p></div>`).join('')}</div></section>`;
    case 'end': return `<section class="slide title end"><div class="col">${brand(lang)}<div class="kicker amber">${esc(d.kicker)}</div><h1>${esc(d.h)}</h1><div class="url">${esc(d.url)}</div><p class="lead">${esc(d.p)}</p></div></section>`;
  }
}

const css = `
*{box-sizing:border-box;margin:0;padding:0}
body{background:#888}
.slide{width:1600px;height:900px;position:relative;overflow:hidden;background:#F5F3EE;color:#171a35;padding:110px 107px 0;font-family:Inter,system-ui,sans-serif;display:block}
html[lang=ar] .slide{font-family:Tajawal,system-ui,sans-serif}
.kicker{font-weight:800;font-size:17px;letter-spacing:.16em;text-transform:uppercase;color:#4338ca;margin-bottom:18px}
html[lang=ar] .kicker{letter-spacing:0;font-size:21px}
.brandmark{display:flex;align-items:center;gap:16px;font-family:Nunito,Inter,system-ui,sans-serif;font-weight:900;font-size:30px;letter-spacing:-.01em;color:#F4F1E8;margin-bottom:34px}
.titlelogo{display:block;width:112px;height:112px;border-radius:26px;margin-bottom:30px;box-shadow:0 14px 36px rgba(0,0,0,.4)}
html[lang=ar] .brandmark{font-family:Tajawal,system-ui,sans-serif;font-size:34px}
.brandmark img{width:64px;height:64px;border-radius:15px;box-shadow:0 10px 28px rgba(0,0,0,.35)}
.kicker.amber{color:#E8A33D}.kicker.light{color:#c7d2fe}
h1{font-size:76px;font-weight:800;letter-spacing:-.02em;line-height:1.1;margin-bottom:26px}
h2{font-size:46px;font-weight:800;letter-spacing:-.015em;line-height:1.15;margin-bottom:40px;max-width:1300px}
html[lang=ar] h1,html[lang=ar] h2{letter-spacing:0}
html[lang=ar] h2{font-size:50px}
.lead{font-size:24px;line-height:1.55;color:#4B5A51;max-width:640px}
html[lang=ar] .lead{font-size:26px}
.narrow{max-width:1300px;margin-top:34px}
.ic{width:34px;height:34px;color:#4338ca;flex:none}
.split{display:flex;gap:60px;padding-right:80px}
html[dir=rtl] .split{padding-right:107px;padding-left:80px}
.split .col{flex:1;min-width:0}
ul{margin-top:26px;padding-inline-start:26px}
ul li{font-size:22px;line-height:1.5;margin-bottom:10px;color:#171a35}
ol{padding-inline-start:30px}
ol li{font-size:25px;line-height:1.48;margin-bottom:16px;padding-inline-start:6px}
html[lang=ar] ol li{font-size:27px;line-height:1.55}
ol li::marker{font-weight:700;color:#4338ca}
.tip{position:absolute;bottom:70px;width:640px;background:#e0e7ff;border-radius:14px;padding:20px 26px;font-size:19px;line-height:1.5;color:#171a35}
html[lang=ar] .tip{font-size:22px}
.step h2{font-size:44px;margin-bottom:34px}
.phones{flex:none;display:flex;gap:26px;align-self:flex-start;background:#E9E5DA;border-radius:28px;padding:22px;margin-top:-50px}
.phones .ph{width:300px;height:649px;border-radius:24px;overflow:hidden;background:#fff;box-shadow:0 10px 30px rgba(20,35,27,.12)}
.phones.n1 .ph{width:330px;height:714px}
.phones.n1{margin-top:-60px}
.phones img{width:100%;display:block}
.phones.dark{background:#1F3329}
.title{background:#171a35;color:#F4F1E8;display:flex;align-items:center;padding-top:0;gap:60px}
.title .col{flex:1}
.title .lead{color:#c7cbe8}
.pills{display:flex;gap:12px;margin-top:30px}.pills span{background:#E8A33D;color:#171a35;font-weight:800;font-size:18px;padding:9px 20px;border-radius:999px}
.title .phones{margin-top:0;align-self:center}
.end .url{font-size:36px;font-weight:800;color:#E8A33D;margin-bottom:22px;direction:ltr;unicode-bidi:isolate}
html[dir=rtl] .end .url{text-align:right}
.part{background:#4338ca;color:#fff;display:flex;flex-direction:column;justify-content:center;padding-top:0}
.part .lead{color:#E3F1E8}
.cards{display:grid;gap:20px}
.cards.c4{grid-template-columns:repeat(4,1fr)}.cards.c2{grid-template-columns:repeat(2,1fr)}.cards.c3{grid-template-columns:repeat(3,1fr)}.cards.c5{grid-template-columns:repeat(5,1fr)}
.card{background:#FFFDF8;border:1px solid #E2DCCD;border-radius:18px;padding:30px 30px;display:flex;flex-direction:column;gap:14px}
.cards.c2 .card{flex-direction:row;gap:22px;align-items:flex-start}
.card h3{font-size:25px;font-weight:800;margin-bottom:8px}
.card p{font-size:19px;line-height:1.5;color:#4B5A51}
html[lang=ar] .card p{font-size:21px}
.small .card{padding:18px 22px;gap:10px}.small .card h3{font-size:21px;margin-bottom:0}.small .card p{font-size:17px;line-height:1.4}
html[lang=ar] .small .card p{font-size:19px}
.faq .card h3{font-size:23px}
.flow{display:flex;align-items:center;gap:18px}
.flow .box{flex:1;background:#FFFDF8;border:2px solid #4338ca;border-radius:18px;padding:28px 30px;min-height:210px}
.flow .box h3{font-size:27px;font-weight:800;margin:14px 0 8px}
.flow .box p{font-size:18px;line-height:1.5;color:#4B5A51}
html[lang=ar] .flow .box p{font-size:20px}
.arrow{width:58px;height:18px;background:#E8A33D;clip-path:polygon(0 30%,65% 30%,65% 0,100% 50%,65% 100%,65% 70%,0 70%);flex:none}
html[dir=rtl] .arrow{transform:scaleX(-1)}
.notes3{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:30px}
.nt{background:#ECE8DD;border-radius:18px;padding:24px 26px;display:flex;gap:16px}
.nt .ic{width:26px;height:26px}
.nt p{font-size:17.5px;line-height:1.5;color:#171a35}
html[lang=ar] .nt p{font-size:19.5px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.stat{background:#FFFDF8;border:1px solid #E2DCCD;border-radius:18px;padding:30px 34px}
.stat b{display:block;font-size:110px;font-weight:800;letter-spacing:-.04em;line-height:1}
.stat.green b{color:#4338ca}
.stat span{font-size:22px;color:#4B5A51}
b{font-weight:700}
`;

const browser = await chromium.launch();
for (const lang of ['en', 'ar']){
  const dir = lang === 'ar' ? path.join(root, 'about/slides/ar') : path.join(root, 'about/slides');
  fs.mkdirSync(dir, { recursive: true });
  const html = `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>${css}</style></head><body>${SLIDES.map(s => slide(s, lang)).join('\n')}</body></html>`;
  const file = path.join(here, `.deck-${lang}.html`);
  fs.writeFileSync(file, html);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await offlineAssets(ctx);
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const els = await page.$$('section.slide');
  for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(dir, `slide-${String(i + 1).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 86 });
  // drop images left over from a longer deck
  for (const f of fs.readdirSync(dir)) { const m = f.match(/^slide-(\d+)\.jpg$/); if (m && +m[1] > els.length) fs.rmSync(path.join(dir, f)); }
  fs.rmSync(file);
  await ctx.close();
  console.log(`${lang}: ${els.length} slides -> ${path.relative(root, dir)}`);
}
await browser.close();
