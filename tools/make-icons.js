// Makes the Tickwise logo files from the colour themes in scripts/themes.js:  node tools/make-icons.js
// Writes icons/theme-<name>.svg (one per theme; the pages show the one for the chosen theme),
// icons/icon.svg + icons/icon-maskable.svg (the default theme, used by the home-screen icon and favicons)
// and the PNGs made from them. The logo: a gold light bulb (the "wise" in Tickwise) with a shared list inside;
// each coloured dot is a person.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { window: { addEventListener(){} }, document: { documentElement: { setAttribute(){}, removeAttribute(){}, style: {} }, styleSheets: [], addEventListener(){}, getElementById(){ return { }; }, createElement(){ return {}; },
  querySelector(){ return null; }, querySelectorAll(){ return []; }, readyState: 'complete', head: { appendChild(){} } }, localStorage: { getItem(){ return null; } } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts/themes.js'), 'utf8'), ctx);
const { THEMES, ORDER, DEFAULT } = ctx.window.TickwiseThemes;

// the bulb: a rounded glass on a two-ring base
const BULB = 'M256 84 C170 84 114 150 114 226 C114 274 138 308 170 336 C184 348 192 362 192 380 H320 C320 362 328 348 342 336 C374 308 398 274 398 226 C398 150 342 84 256 84 Z';
// a four-pointed sparkle centred on (x, y)
const star = (x, y, r) => `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`;
// list rows inside the bulb: each coloured dot is a person, the white bar what they added
const ROWS = t => [[176, 'url(#tw-p1)', 132], [232, 'url(#tw-p2)', 112], [288, t.a, 96]];
const mark = t => `  <circle cx="256" cy="230" r="200" fill="url(#tw-halo)"/>
  <g filter="url(#tw-soft)">
    <path d="${BULB}" fill="url(#tw-gold)"/>
    <rect x="194" y="394" width="124" height="26" rx="13" fill="url(#tw-base)"/>
    <rect x="212" y="428" width="88" height="22" rx="11" fill="${t.paper}"/>
  </g>
  <path d="M146 210 C150 160 184 122 228 110" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="12" stroke-linecap="round"/>
${ROWS(t).map(([y, c, w]) => `  <circle cx="186" cy="${y}" r="18" fill="${c}" stroke="#fff" stroke-width="4"/>
  <rect x="218" y="${y - 11}" width="${w}" height="22" rx="11" fill="#fff"/>`).join('\n')}
  <path d="${star(414, 104, 24)}" fill="#fff"/>
  <path d="${star(448, 156, 11)}" fill="#fff" fill-opacity=".8"/>
  <path d="${star(92, 116, 9)}" fill="#fff" fill-opacity=".6"/>`;
const defs = t => `  <defs>
    <linearGradient id="tw-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.g1}"/><stop offset="1" stop-color="${t.h2}"/></linearGradient>
    <radialGradient id="tw-glow" cx=".22" cy=".12" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="tw-halo"><stop offset=".5" stop-color="#fde68a" stop-opacity=".32"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient>
    <linearGradient id="tw-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset=".55" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/></linearGradient>
    <linearGradient id="tw-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${t.l}"/></linearGradient>
    <linearGradient id="tw-p1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f9a8d4"/><stop offset="1" stop-color="#ec4899"/></linearGradient>
    <linearGradient id="tw-p2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#67e8f9"/><stop offset="1" stop-color="#0891b2"/></linearGradient>
    <filter id="tw-soft" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="${t.h2}" flood-opacity=".6"/></filter>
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
  <g transform="translate(256 256) scale(${scale}) translate(-256 -267)">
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
