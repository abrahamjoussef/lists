// Everything people outside the team read (app, website, terms, help chat, slides, demo video) speaks plain
// language: no hosting or database brands and no talk of servers. The admin page (server/Texts/seed/admin.json)
// is for the team and is not checked. The web address itself (sharedlists.azurewebsites.net) is allowed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const TECH = /azure|firebase|firestore|signalr|asp\.net|\.net\b|\bsql\b|app service|cloud firestore|pull request|server|database|cdnjs|الخادم|خادم|قاعدة البيانات|طلب دمج/i;
const strip = s => s.replace(/sharedlists\.azurewebsites\.net/g, '');

for (const page of ['app', 'site', 'terms', 'help']) {
  test(`${page} texts speak plain language`, () => {
    const texts = JSON.parse(readFileSync(new URL(`../server/Texts/seed/${page}.json`, import.meta.url), 'utf8'));
    for (const [key, t] of Object.entries(texts)) {
      if (key.endsWith('.keys')) continue; // help-chat search words, never shown
      for (const lang of ['en', 'ar']) assert.doesNotMatch(strip(t[lang] ?? ''), TECH, `${page} ${key} (${lang})`);
    }
  });
}

test('slides and demo video speak plain language', async () => {
  const { SLIDES } = await import('../tools/slides/slide-content.js');
  for (const [i, s] of SLIDES.entries()) for (const lang of ['en', 'ar']) assert.doesNotMatch(strip(JSON.stringify(s[lang])), TECH, `slide ${i + 1} (${lang})`);
  assert.doesNotMatch(strip(readFileSync(new URL('../tools/demo-video/video-script.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), TECH);
});
