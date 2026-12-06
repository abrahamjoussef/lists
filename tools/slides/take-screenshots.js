// Takes the phone screenshots the slides use, in one language: node tools/slides/take-screenshots.js en|ar
// Needs a fresh local server (cd server && dotnet run). Saves to tools/slides/shots/<lang>/*.png (not committed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, BASE, phone, register, openShared, sleep } from '../demo-video/app-harness.js';
import { PEOPLE, CONTENT } from '../demo-video/video-script.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const lang = process.argv[2] === 'ar' ? 'ar' : 'en';
const out = path.join(here, 'shots', lang);
fs.mkdirSync(out, { recursive: true });
const who = PEOPLE[lang], C = CONTENT[lang];
const X = lang === 'ar'
  ? { todo: 'أعمال نهاية الأسبوع', todoDesc: 'قبل وصول الضيوف', search: 'حليب', typing: 'عصير برتقال ٣ - بدون سكر', note2: 'وصفة الكبسة', note2Body: 'أرز بسمتي\nدجاج\nبهارات الكبسة', notebookEdit: 'تعديل', omarList: 'مهام العمل', omarItems: ['الاتصال بالبنك', 'تجديد الرخصة'] }
  : { todo: 'Weekend jobs', todoDesc: 'Before the guests arrive', search: 'milk', typing: '3 orange juice - no sugar', note2: 'Dinner on Friday', note2Body: 'Book a table for six\nAsk about the kids menu', omarList: 'Work tasks', omarItems: ['Call the bank', 'Renew licence'] };

const browser = await chromium.launch();
const sara = await phone(browser, { lang, scale: 2 });
const omar = await phone(browser, { lang, scale: 2 });
const shot = async (p, name) => { await sleep(700); await p.screenshot({ path: path.join(out, name + '.png') }); };

await omar.goto(BASE + '/'); await register(omar, who.other, who.otherEmail);
// Omar has one list of his own, so his My space shows it above what Sara shares with him
await omar.click('#createFirstList'); await omar.click('#newListBtn'); await omar.click('.type-pick .chip[data-type="todo"]');
await omar.fill('#lName', X.omarList); await omar.click('#lSave'); await omar.locator('#listSearchBtn.on', { hasText: X.omarList }).waitFor();
for (const it of X.omarItems){ await omar.fill('#addInput', it); await omar.press('#addInput', 'Enter'); await sleep(250); }
await sara.goto(BASE + '/'); await sleep(800);
await shot(sara, 'welcome');
// the sign-up form, filled in with the terms ticked
await sara.click('#heroCta'); await sleep(600);
await sara.fill('#aName', who.me); await sara.fill('#aEmail', who.meEmail);
await sara.fill('#aPass', 'secret123'); await sara.fill('#aPass2', 'secret123');
await sara.locator('#aTerms').check();
await sara.evaluate(() => document.activeElement.blur());
await sara.locator('#authForm').evaluate(f => f.scrollIntoView({ block: 'center' }));
await shot(sara, 'signup');
await sara.click('#aGo');
await sara.locator('#auth.hidden').waitFor({ state: 'attached' }); await sara.locator('#main').waitFor();
await shot(sara, 'empty');
// a new account starts empty: make the first list
await sara.click('#createFirstList'); await sara.click('#newListBtn'); await sara.fill('#lName', C.list); await sara.click('#lSave');
await sara.locator('#listSearchBtn.on', { hasText: C.list }).waitFor(); await sleep(500);

// items
for (const it of C.items){ await sara.fill('#addInput', it); await sara.press('#addInput', 'Enter'); await sleep(250); }
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'items');
await sara.fill('#addInput', X.typing);
await shot(sara, 'typing');
await sara.fill('#addInput', '');
await sara.evaluate(() => document.activeElement.blur());
// tick + history
await sara.click('#mTick');
for (const n of C.tick) await sara.locator('#main .item:not(.done)').filter({ hasText: new RegExp(n, 'i') }).first().locator('.check').click();
await shot(sara, 'tick');
await sara.click('#mHist'); await shot(sara, 'history');
await sara.click('#mPlan');
// search
await sara.click('#searchBtn'); await sara.fill('#itemSearch', X.search); await shot(sara, 'search');
await sara.click('#searchBtn'); await sleep(300);
// + New menu, a to-do list
await sara.click('#newBtn'); await shot(sara, 'newmenu');
await sara.click('#newListBtn'); await sara.click('.type-pick .chip[data-type="todo"]');
await sara.fill('#lName', X.todo); await sara.fill('#lDesc', X.todoDesc);
await shot(sara, 'newlist');
await sara.click('#lSave'); await shot(sara, 'todo');
// a notebook with notes
await sara.click('#newBtn'); await sara.click('#newNotebookBtn');
await sara.fill('#lName', C.notebook); await sara.fill('#lDesc', C.notebookDesc);
await shot(sara, 'newnotebook');
await sara.click('#lSave'); await sleep(400);
await sara.click('#newNoteBtn'); await sara.fill('#nTitle', C.noteTitle); await sara.fill('#nBody', C.noteBody); await sleep(2200);
await shot(sara, 'note');
await sara.click('#nBack'); await sleep(300);
await sara.click('#newNoteBtn'); await sara.fill('#nTitle', X.note2); await sara.fill('#nBody', X.note2Body); await sleep(2200);
await sara.click('#nBack');
await shot(sara, 'notebook');
// edit sheet of the notebook
await sara.click('#editListBtn'); await shot(sara, 'editnotebook');
await sara.keyboard.press('Escape'); await sara.locator('#listSheet').evaluate(e => e.remove()).catch(() => {});
// share the notebook (edit) and the first list (view) with Omar
await sara.click('#shareBtn'); await sara.fill('#shareEmail', who.otherEmail);
await shot(sara, 'share');
await sara.click('#shareAddBtn'); await sleep(900);
if (!(await sara.locator('#shareSheet .member.open').count())) await sara.locator('#shareSheet .member .top').first().click(); await sleep(400);
const row = sara.locator('#shareSheet .acc-row').first();
await row.locator('.seg-b[data-role="view"]').click(); await sleep(800);
await sara.evaluate(() => { const b = document.querySelector('#shareSheet .share-body'); if (b) b.scrollTo({ top: 9999 }); });
await shot(sara, 'share-access');
await sara.click('#shareSheet .icon-btn'); await sleep(300);
// Omar: the notebook shared with him, then he adds to the note
await omar.reload(); await omar.locator('#main').waitFor(); await sleep(800);
await openShared(omar, who.me, C.notebook);
await shot(omar, 'omar-notebook');
await omar.locator('.note-card', { hasText: C.noteTitle }).click();
await omar.locator('#nBody').click(); await omar.keyboard.press('Control+End'); await omar.keyboard.type(C.otherAdds); await sleep(2200);
await omar.click('#nBack'); await sleep(400);
// and writes a new note, so Sara has two notifications
await omar.click('#newNoteBtn'); await omar.fill('#nTitle', C.otherNote); await omar.fill('#nBody', C.otherNoteBody); await sleep(2200);
await omar.click('#nBack');
await openShared(omar, who.me, C.list);
await shot(omar, 'omar-viewonly');
// Sara: the bell shows what Omar did; the panel lists it
await sara.locator('#bellBtn .bell-n').filter({ hasText: '2' }).waitFor({ timeout: 15000 }); await sleep(4500);
await shot(sara, 'bell');
await sara.click('#bellBtn'); await sara.locator('#inboxSheet .n-row').nth(1).waitFor();
await shot(sara, 'inbox');
await sara.click('#inboxClose'); await sleep(300);
// Sara: version history
await sleep(1200);
await sara.locator('.note-card', { hasText: C.noteTitle }).click();
await sara.click('#nHist'); await shot(sara, 'versions');
await sara.locator('.ver-row').first().click(); await shot(sara, 'changes');
await sara.click('#nBack'); await sara.locator('.ver-row').nth(1).click(); await shot(sara, 'restore');
await sara.click('#nBack'); await sara.click('#nBack'); await sara.click('#nBack');
await sara.click('#mHist'); await shot(sara, 'activity');
// the user menu
await sara.click('#mPlan'); await sara.click('#userBtn'); await shot(sara, 'usermenu');
await sara.keyboard.press('Escape'); await sleep(300);
// a budget: the new-budget form, then amounts with a limit
await sara.reload(); await sara.locator('#homeNewBtn').waitFor(); await sleep(600);
await sara.click('#homeNewBtn'); await sara.click('#newBudgetBtn');
await sara.fill('#lName', C.budget); await sara.fill('#lLimit', C.budgetLimit); await sara.fill('#lCurrency', C.budgetCurrency);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'newbudget');
await sara.click('#lSave'); await sara.locator('#addAmount:not(.hidden)').waitFor();
for (const it of C.spend){ await sara.fill('#addInput', it); await sara.press('#addInput', 'Enter'); await sleep(350); }
await sara.locator('#main .item.entry').nth(C.spend.length - 1).waitFor();
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'budget');

// My space (the home page): every list, notebook and budget with its progress, who it's shared with and when it was made
await sara.click('#homeBtn'); await sara.locator('body.home .home-row').nth(3).waitFor(); await sleep(900);
await shot(sara, 'home');
await sara.fill('#homeSearch', X.search); await sleep(1500);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'home-search');
await sara.fill('#homeSearch', ''); await sleep(300);
// Omar's My space: what Sara shared with him, in "Shared with you"
await omar.locator('.person[data-uid]').first().click(); await sleep(800);
await omar.locator('#homeBtn').click().catch(() => {});
await omar.locator('body.home .home-row.shared').first().waitFor(); await sleep(900);
await shot(omar, 'omar-home');

// the app colour: Ocean picked in the account menu
await sara.click('#userBtn'); await sara.locator('#userSheet .theme-swatch').first().waitFor();
await sara.click('#userSheet .theme-swatch[data-theme="ocean"]');
await sara.locator('#userSheet .theme-pick').scrollIntoViewIfNeeded();
await shot(sara, 'theme');
await sara.evaluate(() => window.TickwiseThemes.set('indigo'));

await browser.close();
console.log('shots saved to', path.relative(process.cwd(), out));
