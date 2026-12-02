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

const PAPER = 'M118 88 H238 L290 140 V340 C290 352 280 362 268 362 H118 C106 362 96 352 96 340 V110 C96 98 106 88 118 88 Z';
// a four-pointed sparkle centred on (x, y)
const star = (x, y, r) => `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`;
const mark = t => `  <g transform="rotate(-9 196 220)" filter="url(#tw-soft)">
    <path d="${PAPER}" fill="url(#tw-paper)"/>
    <path d="M238 88 V126 C238 134 244 140 252 140 H290 Z" fill="${t.fold}"/>
    <path d="M126 140 H210 M126 184 H262 M126 228 H262 M126 272 H262 M126 316 H262" stroke="${t.fold}" stroke-width="12" stroke-linecap="round"/>
  </g>
  <g filter="url(#tw-lift)">
    <rect x="186" y="176" width="236" height="236" rx="56" fill="url(#tw-card)"/>
  </g>
  <rect x="187.5" y="177.5" width="233" height="233" rx="54.5" fill="none" stroke="#fff" stroke-width="3"/>
  <path d="M218 236 H390 M218 278 H390 M218 320 H390 M218 362 H390" stroke="${t.paper}" stroke-width="10" stroke-linecap="round"/>
  <path d="M240 296 L286 340 L370 246" fill="none" stroke="${t.d}" stroke-opacity=".25" stroke-width="38" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 6)"/>
  <path d="M240 296 L286 340 L370 246" fill="none" stroke="url(#tw-tick)" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${star(408, 112, 26)}" fill="#fff"/>
  <path d="${star(448, 160, 12)}" fill="#fff" fill-opacity=".8"/>
  <path d="${star(372, 72, 9)}" fill="#fff" fill-opacity=".6"/>`;
const defs = t => `  <defs>
    <linearGradient id="tw-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.g1}"/><stop offset="1" stop-color="${t.h2}"/></linearGradient>
    <radialGradient id="tw-glow" cx=".22" cy=".12" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="tw-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.l}"/><stop offset="1" stop-color="${t.paper}"/></linearGradient>
    <linearGradient id="tw-card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${t.l}"/></linearGradient>
    <linearGradient id="tw-tick" gradientUnits="userSpaceOnUse" x1="240" y1="340" x2="370" y2="246"><stop offset="0" stop-color="${t.d}"/><stop offset="1" stop-color="${t.g1}"/></linearGradient>
    <filter id="tw-soft" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#000" flood-opacity=".22"/></filter>
    <filter id="tw-lift" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="${t.h2}" flood-opacity=".55"/></filter>
  </defs>`;
// background: the theme gradient, a soft light from the top left and a thin bright rim
const bg = rx => `  <rect width="512" height="512"${rx ? ` rx="${rx}"` : ''} fill="url(#tw-bg)"/>
  <rect width="512" height="512"${rx ? ` rx="${rx}"` : ''} fill="url(#tw-glow)"/>` + (rx ? `
  <rect x="2" y="2" width="508" height="508" rx="${rx - 2}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="4"/>` : '');
const rounded = t => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <title>Tickwise</title>
${defs(t)}
${bg(116)}
${mark(t)}
</svg>
`;
// full-bleed square; the mark is scaled into the middle so launchers that crop to a circle keep all of it
const square = (t, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <title>Tickwise</title>
${defs(t)}
${bg(0)}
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
