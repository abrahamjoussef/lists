// The friendly page people see when Tickwise can't be reached: one copy in sw.js (people who have opened Tickwise
// on that device before) and one in the Cloudflare Worker (everyone). See cloudflare/README.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare/unavailable-page.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const block = src => { const m = /\/\/ ---- the page people see[\s\S]*?\/\/ ---- end of the unavailable page ----/.exec(src); assert.ok(m); return m[0]; };
const URL_ = 'https://tickwise.incodiya.com/';
async function ask(origin, headers = { Accept: 'text/html' }, method = 'GET'){
  const real = globalThis.fetch;
  globalThis.fetch = async () => { if (origin instanceof Error) throw origin; return origin; };
  try { return await worker.fetch(new Request(URL_, { method, headers })); } finally { globalThis.fetch = real; }
}

test('sw.js and the Cloudflare Worker hold the same page', () => {
  assert.equal(block(read('sw.js')), block(read('cloudflare/unavailable-page.js')));
});

test('the page speaks plain language, in English and Arabic, and loads nothing from elsewhere', async () => {
  const html = await (await ask(new Response('error code: 1033', { status: 530 }))).text();
  assert.match(html, /Tickwise is taking a short break/);
  assert.match(html, /تيك وايز في استراحة قصيرة/);
  assert.doesNotMatch(html, /cloudflare|tunnel|server|error|1033|الخادم/i);
  assert.doesNotMatch(html, /\b(?:src|href)=|url\((?!#)|@import/);
});

test('opening a page while Tickwise is down shows the friendly page, marked as temporary and never kept', async () => {
  for (const origin of [new Response('error code: 1033', { status: 530 }), new Response('', { status: 502 }), new Response('', { status: 503 }), new Error('no connection')]){
    const res = await ask(origin);
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.match(await res.text(), /short break/);
  }
});

test('everything else passes through untouched', async () => {
  const page = new Response('app', { status: 200 }), missing = new Response('', { status: 404 }), api = new Response('error code: 1033', { status: 530 });
  assert.equal(await ask(page), page);
  assert.equal(await ask(missing), missing);
  assert.equal(await ask(api, { Accept: '*/*' }), api);                      // the app's own request
  assert.equal(await ask(api, { Accept: 'text/html' }, 'POST'), api);
});
