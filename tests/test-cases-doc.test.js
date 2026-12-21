// The "Tickwise — Test Cases" list (tests/TEST-CASES.md) names every browser test case; re-write it with
// `node tools/test-cases.js` after adding or renaming one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { testCases, render } from '../tools/test-cases.js';

test('tests/TEST-CASES.md lists every browser test case and is up to date', () => {
  const cases = testCases();
  assert.ok(cases.length > 100);
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length, 'two test cases share an id');
  assert.equal(readFileSync(new URL('./TEST-CASES.md', import.meta.url), 'utf8'), render(cases), 'run: node tools/test-cases.js');
});
