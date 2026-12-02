// Makes the Tickwise logo files from the colour themes in scripts/themes.js:  node tools/make-icons.js
// Writes icons/theme-<name>.svg (one per theme; the pages show the one for the chosen theme),
// icons/icon.svg + icons/icon-maskable.svg (the default theme, used by the home-screen icon and favicons)
// and the PNGs made from them. The logo: a sheet of lined paper behind a white lined sheet with a tick (a shared list).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { window: {}, document: { documentElement: { setAttribute(){} }, getElementById(){ return { }; }, createElement(){ return {}; },
  querySelector(){ return null; }, querySelectorAll(){ return []; }, readyState: 'complete', head: { appendChild(){} } }, localStorage: { getItem(){ return null; } } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/themes.js'), 'utf8'), ctx);
const { THEMES, ORDER, DEFAULT } = ctx.window.TickwiseThemes;

const mark = t => `  <g transform="rotate(-9 196 220)">
    <path d="M118 88 H238 L290 140 V340 C290 352 280 362 268 362 H118 C106 362 96 352 96 340 V110 C96 98 106 88 118 88 Z" fill="#000" fill-opacity=".16" transform="translate(0 10)"/>
    <path d="M118 88 H238 L290 140 V340 C290 352 280 362 268 362 H118 C106 362 96 352 96 340 V110 C96 98 106 88 118 88 Z" fill="${t.paper}"/>
    <path d="M238 88 V126 C238 134 244 140 252 140 H290 Z" fill="${t.fold}"/>
    <path d="M126 140 H210 M126 184 H262 M126 228 H262 M126 272 H262 M126 316 H262" stroke="${t.fold}" stroke-width="12" stroke-linecap="round"/>
  </g>
  <rect x="186" y="176" width="236" height="236" rx="56" fill="#000" fill-opacity=".2" transform="translate(0 10)"/>
  <rect x="186" y="176" width="236" height="236" rx="56" fill="#fff"/>
  <path d="M218 236 H390 M218 278 H390 M218 320 H390 M218 362 H390" stroke="${t.paper}" stroke-width="10" stroke-linecap="round"/>
  <path d="M240 296 L286 340 L370 246" fill="none" stroke="${t.a}" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>`;
const defs = t => `  <defs><linearGradient id="tw-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.g1}"/><stop offset="1" stop-color="${t.h2}"/></linearGradient></defs>`;
const rounded = t => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <title>Tickwise</title>
${defs(t)}
  <rect width="512" height="512" rx="116" fill="url(#tw-bg)"/>
${mark(t)}
</svg>
`;
// full-bleed square; the mark is scaled into the middle so launchers that crop to a circle keep all of it
const square = (t, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <title>Tickwise</title>
${defs(t)}
  <rect width="512" height="512" fill="url(#tw-bg)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-259 -250)">
${mark(t)}
  </g>
</svg>
`;

const out = (f, s) => fs.writeFileSync(path.join(root, f), s);
for (const name of ORDER) out(`icons/theme-${name}.svg`, rounded(THEMES[name]));
const def = THEMES[DEFAULT];
out('icons/icon.svg', rounded(def));
out('icons/icon-maskable.svg', square(def, 0.78));

const browser = await chromium.launch();
async function png(svg, file, size){
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: path.join(root, file), omitBackground: true });
  await page.close();
}
await png(rounded(def), 'icons/icon-512.png', 512);
await png(rounded(def), 'icons/icon-192.png', 192);
await png(rounded(def), 'icons/favicon-32.png', 32);
await png(square(def, 0.78), 'icons/icon-maskable-512.png', 512);
await png(square(def, 0.9), 'icons/apple-touch-icon.png', 180);
await browser.close();
console.log('icons written for', ORDER.join(', '), '(default ' + DEFAULT + ')');
