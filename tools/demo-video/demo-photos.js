// Pictures for the demo video and the slides (a photo on an item, photos on a note), drawn here so no real photo is needed.
// makePhoto(browser, name) renders one to a JPEG in the temp folder and returns its path.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// a business card lying on a desk
function businessCard(name, job, company, address, rtl){
  const x = rtl ? 800 : 160, at = rtl ? 'text-anchor="start" direction="rtl"' : 'text-anchor="start"', font = "font-family=\"Tajawal,'Noto Sans Arabic',Arial,sans-serif\"";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
    <rect width="960" height="600" fill="#b98d62"/><rect x="92" y="72" width="784" height="464" rx="18" fill="#000" opacity=".16"/>
    <rect x="84" y="60" width="784" height="464" rx="18" fill="#fffdf8"/><rect x="84" y="60" width="784" height="126" rx="18" fill="#14532d"/><rect x="84" y="150" width="784" height="36" fill="#14532d"/>
    <text x="${x}" y="142" ${at} ${font} font-size="50" font-weight="700" fill="#fff">${company}</text>
    <text x="${x}" y="280" ${at} ${font} font-size="54" font-weight="700" fill="#14231b">${name}</text>
    <text x="${x}" y="332" ${at} ${font} font-size="32" fill="#4b5a51">${job}</text>
    <text x="${x}" y="418" text-anchor="${rtl ? 'end' : 'start'}" ${font} font-size="32" fill="#14231b">+966 55 000 0101</text>
    <text x="${x}" y="470" ${at} ${font} font-size="32" fill="#14231b">${address}</text></svg>`;
}

const ART = {
  // a box of six eggs on a kitchen counter
  eggs: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720" viewBox="0 0 960 720">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6efe2"/><stop offset="1" stop-color="#e9dcc3"/></linearGradient>
    <radialGradient id="egg" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff8ee"/><stop offset=".7" stop-color="#f1dcc0"/><stop offset="1" stop-color="#d9b88f"/></radialGradient></defs>
    <rect width="960" height="720" fill="url(#bg)"/><rect y="520" width="960" height="200" fill="#cdb48f"/>
    <rect x="150" y="300" width="660" height="290" rx="34" fill="#a7c4d9"/><rect x="150" y="300" width="660" height="70" rx="30" fill="#8fb1ca"/>
    ${[0,1,2].flatMap(c=>[0,1].map(r=>`<ellipse cx="${260+c*220}" cy="${405+r*120}" rx="66" ry="52" fill="url(#egg)" stroke="#c9a77c" stroke-width="3"/>`)).join('')}
    <rect x="330" y="200" width="300" height="80" rx="16" fill="#fff" stroke="#8fb1ca" stroke-width="5"/>
    <text x="480" y="254" font-family="Arial,sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="#3f6f93">FREE RANGE · 6</text>
  </svg>`,
  // a beach with an umbrella, for a note about a beach day
  beach: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720" viewBox="0 0 960 720">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc6ef"/><stop offset="1" stop-color="#cfeefc"/></linearGradient></defs>
    <rect width="960" height="720" fill="url(#sky)"/><circle cx="780" cy="140" r="70" fill="#ffd45c"/>
    <path d="M0 360 Q240 330 480 360 T960 350 V480 H0Z" fill="#2f9bc4"/><path d="M0 410 Q240 390 480 412 T960 400 V480 H0Z" fill="#53b6d8"/>
    <path d="M0 470 Q300 440 960 470 V720 H0Z" fill="#f2d79b"/>
    <line x1="420" y1="300" x2="470" y2="640" stroke="#6b4a2b" stroke-width="10"/>
    <path d="M250 330 Q420 170 600 290 Z" fill="#ef6b5b"/><path d="M330 300 Q420 200 470 310 Z" fill="#fff" opacity=".85"/>
    <rect x="520" y="560" width="200" height="40" rx="10" fill="#3aa58b"/><rect x="540" y="575" width="160" height="10" rx="5" fill="#fff" opacity=".6"/>
  </svg>`,
  'card-en': businessCard('Khalid Mansour', 'Sales manager', 'NAJD TRADING', 'King Road, Riyadh'),
  'card-ar': businessCard('خالد منصور', 'مدير المبيعات', 'نجد للتجارة', 'طريق الملك، الرياض', true),
};

export async function makePhoto(browser, name){
  const file = path.join(os.tmpdir(), `tickwise-${name}.jpg`);
  if (fs.existsSync(file)) return file;
  const page = await browser.newPage({ viewport: { width: 960, height: name.startsWith('card') ? 600 : 720 } });
  await page.setContent(`<style>html,body{margin:0}</style>${ART[name]}`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  await page.close();
  return file;
}
