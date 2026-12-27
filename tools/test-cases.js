// Writes tests/TEST-CASES.md, the "Tickwise — Test Cases" list: every browser test case with its id, grouped by area.
// The ids are the ones in tests/e2e/*.e2e.test.js. Run after adding or renaming a case:  node tools/test-cases.js
// (npm test checks that the list is up to date.)
import { readFileSync, writeFileSync } from 'node:fs';

const AREAS = {
  WEL: 'Welcome screen', AUTH: 'Accounts and sign-in', LANG: 'Language', THEME: 'Colours, light and dark', MENU: 'Account menu',
  TOP: 'Top bar', PEOPLE: 'Top bar and people toggle', HOME: 'My pocket (home page)', NEW: '+ New', LIST: 'Lists', ITEM: 'Items',
  TICK: 'Ticking off', HIST: 'History', SRCH: 'Search', RAIL: 'Long lists', SCROLL: 'Scrolling', BACK: 'Going back', FLICK: 'No flicker',
  DATE: 'Dates', DUE: 'Due dates', REPEAT: 'Repeating items', REMIND: 'Reminders', RECIPE: 'Recipes', TPL: 'Templates', PHOTO: 'Photos', FILE: 'Attachments',
  NOTE: 'Notebooks', RICH: 'Formatted notes', VER: 'Version history', BUD: 'Budgets', SPLIT: 'Split costs', WEIGHT: 'Weight tracker', CIRCLE: 'Savings circle',
  COLLECT: 'Money collections', CONTACT: 'Contacts', ARCH: 'Archive', SHARE: 'Sharing', ASSIGN: 'Giving items to people', NOTIF: 'Notifications',
  PUSH: 'Phone notifications', OFF: 'Offline', HELP: 'Help', SITE: 'Website', ADM: 'Admin page',
};
const FILES = ['tests/e2e/app.e2e.test.js', 'tests/e2e/admin.e2e.test.js'];

export function testCases(){
  const cases = [];
  for (const f of FILES){
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/^test\((['"`])((?:\\.|(?!\1).)*)\1/gm)){
      const title = m[2].replace(/\\(.)/g, '$1'), id = title.split(' ')[0];
      cases.push({ id, area: id.split('-')[0], text: title.slice(id.length + 1), file: f });
    }
  }
  return cases;
}

export function render(cases){
  const areas = [...new Set(cases.map(c => c.area))];
  let md = '# Tickwise — Test Cases\n\n';
  md += 'Every browser test case, by area. Each id matches a test in `tests/e2e/` (run them with `npm run test:e2e`, see `tools/README.md`).\n';
  md += 'This file is written by `node tools/test-cases.js`; `npm test` fails if it is out of date.\n\n';
  md += `${cases.length} cases in ${areas.length} areas.\n`;
  for (const a of areas){
    const cs = cases.filter(c => c.area === a);
    md += `\n## ${AREAS[a] || a}\n\n| Id | What is checked |\n|---|---|\n`;
    for (const c of cs) md += `| ${c.id} | ${c.text.replace(/\|/g, '\\|')} |\n`;
  }
  return md;
}

if (import.meta.url === `file://${process.argv[1]}`){
  const cases = testCases();
  writeFileSync(new URL('../tests/TEST-CASES.md', import.meta.url), render(cases));
  console.log(`tests/TEST-CASES.md: ${cases.length} cases`);
}
