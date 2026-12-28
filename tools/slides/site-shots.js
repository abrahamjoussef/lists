// The phone screens on the website: node tools/slides/site-shots.js   (after take-screenshots.js en and ar)
// Copies a few of the slide screenshots to about/shots/<lang>/<name>.jpg, as small JPEGs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../demo-video/app-harness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
export const SITE_SHOTS = ['home-cards', 'items', 'notebook', 'note', 'tick', 'versions', 'budget', 'split', 'weight', 'collect', 'circle', 'contact', 'share-access', 'inbox', 'remind', 'note-photos'];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const lang of ['en', 'ar']){
  const out = path.join(root, 'about/shots', lang); fs.mkdirSync(out, { recursive: true });
  for (const name of SITE_SHOTS){
    const src = path.join(here, 'shots', lang, name + '.png');
    if (!fs.existsSync(src)) throw new Error('missing ' + src + ' (run take-screenshots.js ' + lang + ' first)');
    await page.setContent(`<style>html,body{margin:0}img{width:390px;height:844px;display:block;object-fit:cover;object-position:top}</style><img src="data:image/png;base64,${fs.readFileSync(src).toString('base64')}">`);
    await page.locator('img').evaluate(i => i.decode());
    await page.screenshot({ path: path.join(out, name + '.jpg'), type: 'jpeg', quality: 80 });
  }
}
await browser.close();
console.log('site shots written to about/shots/{en,ar}/');
