// Shared helpers for the demo video, the slide screenshots and the browser tests.
// They drive the real app on a local server: `cd server && dotnet run` (in-memory data, http://localhost:5080).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const BASE = process.env.APP_URL || 'http://localhost:5080';

// Machines without internet access to cdnjs / Google Fonts can point these at local copies:
//   SIGNALR_JS=.../signalr.min.js   (from `npm pack @microsoft/signalr@8.0.7`)
//   FONTS_DIR=...                   (folder holding the unpacked @fontsource/nunito, tajawal and inter packages)
export async function offlineAssets(ctx){
  if (process.env.SIGNALR_JS){
    const js = fs.readFileSync(process.env.SIGNALR_JS, 'utf8');
    await ctx.route(/cdnjs\.cloudflare\.com.*signalr/, r => r.fulfill({ body: js, contentType: 'application/javascript' }));
  }
  if (process.env.FONTS_DIR){
    const dir = process.env.FONTS_DIR;
    const file = (pkg, name) => `https://fontfiles.local/${pkg}/${name}`;
    const pkgOf = n => fs.readdirSync(dir).find(d => d.startsWith('fontsource-' + n) && !d.endsWith('.tgz'));
    let css = '';
    const nun = pkgOf('nunito'), taj = pkgOf('tajawal'), int = pkgOf('inter');
    const latin = 'U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2190-21FF';
    for (const w of [400, 500, 600, 700, 800, 900]){
      if (nun) css += `@font-face{font-family:Nunito;font-weight:${w};font-display:block;src:url(${file(nun, `package/files/nunito-latin-${w}-normal.woff2`)});unicode-range:${latin}}\n`;
      if (int) css += `@font-face{font-family:Inter;font-weight:${w};font-display:block;src:url(${file(int, `package/files/inter-latin-${w}-normal.woff2`)});unicode-range:${latin}}\n`;
    }
    for (const w of [400, 500, 700, 800]) if (taj){
      css += `@font-face{font-family:Tajawal;font-weight:${w};font-display:block;src:url(${file(taj, `package/files/tajawal-arabic-${w}-normal.woff2`)});unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}\n`;
      css += `@font-face{font-family:Tajawal;font-weight:${w};font-display:block;src:url(${file(taj, `package/files/tajawal-latin-${w}-normal.woff2`)});unicode-range:${latin}}\n`;
    }
    await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({ body: css, contentType: 'text/css' }));
    await ctx.route(/fonts\.gstatic\.com/, r => r.abort());
    await ctx.route(/fontfiles\.local/, r => r.fulfill({ body: fs.readFileSync(path.join(dir, new URL(r.request().url()).pathname)), contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' } }));
  }
}

export async function phone(browser, { lang = 'en', scale = 1, viewport = { width: 390, height: 844 }, userAgent } = {}){
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, serviceWorkers: 'block', userAgent, locale: lang === 'ar' ? 'ar-SA' : 'en-GB' });
  await offlineAssets(ctx);
  await ctx.addInitScript(l => { try { if (!localStorage.getItem('listsLang')) localStorage.setItem('listsLang', l); } catch (e) {} }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  return page;
}

// sign up through the welcome screen (page or frame)
export async function register(p, name, email, pass = 'secret123', { typeDelay = 0 } = {}){
  await p.locator('#auth:not(.hidden)').waitFor();
  await p.locator('#heroCta').click();
  const fill = async (sel, v) => typeDelay ? p.locator(sel).pressSequentially(v, { delay: typeDelay }) : p.locator(sel).fill(v);
  await fill('#aName', name); await fill('#aEmail', email); await fill('#aPass', pass); await fill('#aPass2', pass);
  await p.locator('#aTerms').check();
  await p.locator('#aGo').click();
  await p.locator('#auth.hidden').waitFor({ state: 'attached' });
  await p.locator('#main').waitFor();
}

// open another person's list or notebook (top row chip, then the tab)
export async function openShared(p, ownerName, listName){
  await p.locator('.person[data-uid]', { hasText: ownerName }).click();
  await switchList(p, listName);
}

// open one of the lists, notebooks or budgets: from the home page, or the switcher's "All lists" sheet (v81)
export async function switchList(p, name){
  if (await p.locator('body:not(.home) #listSearchBtn.on', { hasText: name }).count()) return;
  // after switching person the page may still be loading: wait until either the home page or a list is showing
  await p.locator('body.home .home-row, body:not(.home) #listSearchBtn').first().waitFor();
  if (await p.locator('body.home').count()) await p.locator('.home-row', { hasText: name }).first().locator('.home-open').click();
  else { await p.locator('#listSearchBtn').click(); await p.locator('#listPicker .lp-row', { hasText: name }).first().click(); }
  await p.locator('#listSearchBtn.on', { hasText: name }).waitFor();
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

// past weigh-ins for the open weight tracker (page or frame), so its chart has some weeks to show:
// rows are [weight, daysAgo]; saved through the app's own address with the signed-in person's session
export async function seedWeighIns(p, rows){
  const failed = await p.evaluate(async rows => {
    const tok = localStorage.getItem('sl.token'), owner = localStorage.getItem('listsOwner');
    const list = localStorage.getItem('lastList:' + owner);
    const z = n => String(n).padStart(2, '0');
    const bad = [];
    for (const [weight, ago] of rows){
      const d = new Date(); d.setDate(d.getDate() - ago);
      const day = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
      const id = 'w' + Math.random().toString(36).slice(2, 12) + ago;
      const r = await fetch('api/act/weighin.add', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, list, id, weight, day, note: '' }) });
      if (!r.ok) bad.push(r.status + ' ' + await r.text());
    }
    return bad;
  }, rows);
  if (failed.length) throw new Error('weigh-ins not saved: ' + failed.join('; '));
}

// write a formatted note in the open note (page or frame; v119 formatting bar): a heading, a line with a bold time,
// a line with a red time, then a checklist whose first row is ticked. F = CONTENT[lang].rich. `click` lets the video show its taps.
// The text is typed first and the bold and colour put on afterwards, on just those words, so nothing after them takes it on.
export async function writeRichNote(p, { keyboard, mouse }, F, { click = l => l.click(), delay = 0, rtl = false } = {}){
  const k = { type: s => keyboard.type(s, { delay }), press: s => keyboard.press(s) };
  const ed = p.locator('#nBody');
  const select = word => ed.evaluate((e, w) => {
    const it = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
    while ((n = it.nextNode())){ const i = n.data.indexOf(w); if (i >= 0){ const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); return; } }
    throw new Error('not in the note: ' + w);
  }, word);
  await click(ed);
  await k.type(F.head); await click(p.locator('#rtText')); await click(p.locator('#rtH3'));
  await k.press('End'); await k.press('Enter');
  await k.type(F.boldPre + F.bold); await k.press('Enter');
  await k.type(F.redPre + F.red); await k.press('Enter');
  await click(p.locator('#rtChecks'));
  for (const [i, c] of F.checks.entries()){ if (i) await k.press('Enter'); await k.type(c); }
  await select(F.bold); await click(p.locator('#rtBold'));
  await select(F.red); await click(p.locator('#rtColour')); await click(p.locator('#rtC-red'));
  // tick the first row: tap its box, just before the row's start edge
  const box = await p.locator('#nBody ul.checks > li').first().boundingBox();
  await mouse.click(rtl ? box.x + box.width + 14 : box.x - 14, box.y + box.height / 2);
  // and leave the cursor at the end of the note
  await ed.evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
}
