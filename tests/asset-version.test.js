// The server marks styles.css and the .js files as immutable for a year (keyed by ?v=), so a release that
// changes them but keeps the old ?v= is never seen by browsers that already have the file. This happened
// with v40: the new delete buttons were in styles.css but browsers kept the v38 copy.
// These checks make every ?v= the same and equal to the service worker's VERSION.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FILES = ['index.html', 'sw.js', 'admin/index.html', 'new-password/index.html', ...['app', 'data-store', 'list-logic', 'account', 'translations', 'list-types', 'help-chat', 'loading-feedback', 'photos', 'attachments', 'notifications', 'themes', 'scroll-lock', 'rich-text', 'new-password'].map(n => 'scripts/' + n + '.js')];

test('every ?v= on app files matches the service worker VERSION', () => {
  const version = read('sw.js').match(/const VERSION = 'v(\d+)'/)[1];
  for (const f of FILES){
    for (const m of read(f).matchAll(/\b[\w-]+\.(?:css|js)\?v=(\d+)/g))
      assert.equal(m[1], version, `${f}: ${m[0]} should be ?v=${version}`);
  }
});

// Cache.addAll() rejects a list with the same file twice, and then the service worker never installs, so the
// installed app has no copy to open while the server wakes up (a white page). v73 to v78 had theme-ocean.svg twice.
test('the service worker app files are listed once each and all exist', () => {
  const sw = read('sw.js');
  const files = [...sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(files.length > 10);
  assert.equal(new Set(files).size, files.length, 'duplicates: ' + files.filter((f, i) => files.indexOf(f) !== i).join(', '));
  for (const f of files){
    const path = f.replace(/^\.\//, '').replace(/\?.*$/, '');
    if (path) read(path);   // throws if the file is missing
  }
});

test('the service worker never keeps an app page whose labels lack their words (filled by the old server mid-deploy)', () => {
  const src = read('sw.js'), start = src.indexOf('function wholePage('), end = src.indexOf('\n}\n', start) + 2;
  const wholePage = new Function(src.slice(start, end) + '; return wholePage;')();
  const page = (texts, body) => `<h3 data-i18n="payTitle"></h3>${body||''}<script type="application/json" id="texts">${texts}</script>`;
  assert.equal(wholePage(page('{"en":{"payTitle":"Record a payment"},"ar":{}}')), true);
  // the old server's words: the new label has none
  assert.equal(wholePage(page('{"en":{"cancel":"Cancel"},"ar":{}}')), false);
  assert.equal(wholePage(page('{"en":{"payTitle":"x"},"ar":{}}', '<input data-i18n-ph="payNotePh">')), false);
  // the bare template
  assert.equal(wholePage('<h3 data-i18n="payTitle"></h3><script id="texts"></script>'), false);
});
