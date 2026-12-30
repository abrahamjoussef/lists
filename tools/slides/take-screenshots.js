// Takes the phone screenshots the slides use, in one language: node tools/slides/take-screenshots.js en|ar
// Needs a fresh local server (cd server && dotnet run). Saves to tools/slides/shots/<lang>/*.png (not committed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, BASE, phone, register, openShared, switchList, sleep, seedWeighIns, writeRichNote } from '../demo-video/app-harness.js';
import { PEOPLE, CONTENT } from '../demo-video/video-script.js';
import { makePhoto } from '../demo-video/demo-photos.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const lang = process.argv[2] === 'ar' ? 'ar' : 'en';
const out = path.join(here, 'shots', lang);
fs.mkdirSync(out, { recursive: true });
const who = PEOPLE[lang], C = CONTENT[lang];
const X = lang === 'ar'
  ? { todo: 'أعمال نهاية الأسبوع', todoDesc: 'قبل وصول الضيوف', search: 'حليب', typing: 'عصير برتقال ٣ - بدون سكر', note2: 'وصفة الكبسة', note2Body: 'أرز بسمتي\nدجاج\nبهارات الكبسة', notebookEdit: 'تعديل', omarList: 'مهام العمل', omarItems: ['الاتصال بالبنك', 'تجديد الرخصة'], recipeList: 'فطائر الأحد', recipe: 'المكونات\n- ٢ كوب طحين\n- ٣ بيضات\n- ٢٠٠ مل حليب\n- ٥٠ غرام زبدة\n- رشة ملح\nالطريقة\nاخلط كل المكونات واخبزها', have: 'ملح' }
  : { todo: 'Weekend jobs', todoDesc: 'Before the guests arrive', search: 'milk', typing: '3 orange juice - no sugar', note2: 'Dinner on Friday', note2Body: 'Book a table for six\nAsk about the kids menu', omarList: 'Work tasks', omarItems: ['Call the bank', 'Renew licence'], recipeList: 'Sunday pancakes', recipe: 'Ingredients\n- 2 cups flour\n- 3 eggs\n- 200 ml milk\n- 50 g butter\n- a pinch of salt\nMethod\nMix it all and cook', have: 'Salt' };

const browser = await chromium.launch();
const sara = await phone(browser, { lang, scale: 2 });
const omar = await phone(browser, { lang, scale: 2 });
const itemRow = (p, name) => p.locator('#main .item:not(.done)').filter({ hasText: name }).first();
const pick = async (p, click, file) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), click()]); await fc.setFiles(file); };
const dueAt = () => { const d = new Date(); d.setDate(d.getDate() + 1); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T18:00`; };
// the list's own tabs (List, Tick off, History) and search hide while the title is slim: scroll back to the top first
const head = async (p, sel) => { await p.evaluate(() => window.scrollTo(0, 0)); await sleep(350); await p.click(sel); };
const shot = async (p, name) => { await sleep(700); await p.screenshot({ path: path.join(out, name + '.png') }); };

await omar.goto(BASE + '/'); await register(omar, who.other, who.otherEmail);
// Omar has one list of his own, so his My pocket shows it above what Sara shares with him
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
// an item that comes back every week (times are for the Reminders page), then a photo
await itemRow(sara, C.due).locator('.body').click(); await sara.locator('#eRepeat').waitFor();
await sara.selectOption('#eRepeat', 'week');
await sara.locator('#eRepeat').scrollIntoViewIfNeeded(); await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'due-edit');
await sara.click('#eSave'); await sleep(500);
await itemRow(sara, C.photo).locator('.body').click(); await sara.locator('#ePhotoAdd').waitFor();
await pick(sara, () => sara.click('#ePhotoAdd'), await makePhoto(browser, 'eggs'));
await sara.locator('#ePhotoThumb img').waitFor({ timeout: 15000 }); await sara.click('#eSave'); await sleep(600);
await itemRow(sara, C.photo).locator('.item-photo img').waitFor();
await shot(sara, 'due');
await itemRow(sara, C.photo).locator('.item-photo').click();
await sara.waitForFunction(() => { const i = document.querySelector('#photoView img'); return i && i.naturalWidth > 100; });
await shot(sara, 'photo');
await sara.click('#photoClose'); await sleep(300);
// tick + history
await head(sara, '#mTick');
for (const n of C.tick) await sara.locator('#main .item:not(.done)').filter({ hasText: new RegExp(n, 'i') }).first().locator('.check').click();
await shot(sara, 'tick');
await head(sara, '#mHist'); await shot(sara, 'history');
await head(sara, '#mPlan');
// search
await head(sara, '#itemSearch'); await sara.fill('#itemSearch', X.search); await shot(sara, 'search');
await sara.fill('#itemSearch', ''); await sleep(300);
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
// the first note is formatted (v119): a heading, a bold time, a red time and a checklist
await sara.click('#newNoteBtn'); await sara.fill('#nTitle', C.noteTitle);
await writeRichNote(sara, sara, C.rich, { rtl: lang === 'ar' }); await sleep(2200);
await sara.locator('#nBody h3').click(); await sara.keyboard.press('End'); await sleep(300);
await shot(sara, 'note');
// the Aa menu (style, size, more) with the cursor in the heading, then the colours with the red time selected
await sara.click('#rtText'); await sara.locator('.rt-pop').waitFor();
await shot(sara, 'note-style');
await sara.click('#rtText'); await sara.locator('#nBody .c-red').evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); });
await sara.click('#rtColour'); await sara.locator('.rt-pop').waitFor();
await shot(sara, 'note-colour');
await sara.click('#rtColour'); await sleep(1500);
await sara.click('#nBack'); await sleep(300);
await sara.click('#newNoteBtn'); await sara.fill('#nTitle', X.note2); await sara.fill('#nBody', X.note2Body); await sleep(2200);
await sara.click('#nBack');
// a photo on the first note
await sara.locator('.note-card', { hasText: C.noteTitle }).click(); await sara.locator('#nPhotoAdd').waitFor();
await pick(sara, () => sara.click('#nPhotoAdd'), await makePhoto(browser, 'beach'));
await sara.locator('#nPhotos .photo-thumb img').waitFor({ timeout: 15000 }); await sleep(600);
await sara.evaluate(() => document.activeElement && document.activeElement.blur());
await shot(sara, 'note-photos');
await sara.click('#nBack'); await sleep(400);
await shot(sara, 'notebook');
// edit sheet of the notebook
await sara.click('#editListBtn'); await shot(sara, 'editnotebook');
await sara.keyboard.press('Escape'); await sara.locator('#listSheet').evaluate(e => e.remove()).catch(() => {});
// share the notebook (edit) and the first list (view) with Omar
await sara.click('#shareBtn'); await sara.click('#shareNewBtn'); await sara.fill('#shareEmail', who.otherEmail);
// the open notebook is ticked already; tick the shopping list too
await sara.locator('#sharePick .pick', { hasText: C.list }).first().click(); await sleep(300);
await shot(sara, 'share');
await sara.click('#shareAddBtn'); await sleep(900);
if (!(await sara.locator('#shareSheet .member.open').count())) await sara.locator('#shareSheet .member .top').first().click(); await sleep(400);
const row = sara.locator('#shareSheet .acc-row', { hasText: C.list }).first();
await row.locator('.seg-b[data-role="view"]').click(); await sleep(800);
await sara.evaluate(() => { const b = document.querySelector('#shareSheet .share-body'); if (b) b.scrollTo({ top: 9999 }); });
await shot(sara, 'share-access');
// back to the tabs: People (everyone you share with), then My things (each one with who can open it)
if (await sara.locator('#shareSubBack').count()) await sara.click('#shareSubBack'); await sleep(500);
await shot(sara, 'share-people');
await sara.click('#shareSheet .st-tab[data-tab="things"]'); await sleep(500);
await shot(sara, 'share-things');
await sara.click('#shareBack'); await sleep(300);
// v126: one Reminders page; + New > Reminder writes one straight away. One comes again every 15 minutes until 8 pm
// and is shared with Omar, one is at a set time, one still needs a time.
const RM = lang === 'ar'
  ? { med: 'أخذ الدواء', bday: 'عيد ميلاد أمي', call: 'الاتصال بجدتي' }
  : { med: 'Take my medicine', bday: "Mum's birthday", call: 'Call grandma' };
const addReminder = async (name, time, every, until) => {
  // the first from + New > Reminder; on the Reminders page, the box at the bottom
  if (await sara.locator('body.rpage').count()) { await sara.fill('#addInput', name); await sara.press('#addInput', 'Enter'); }
  else { await sara.click('#newBtn'); await sara.click('#newReminderBtn'); }
  await sara.locator('#main.reminders').waitFor(); await sara.locator('#sheet:not(.hidden) #eName').waitFor(); await sleep(300);
  await sara.fill('#eName', name);
  if (!time) { await sara.click('#eDueClear'); return; }
  await sara.fill('#eDue', dueAt().replace('T18:00', 'T' + time));
  if (every) { await sara.locator('#eEveryBox:visible').waitFor(); await sara.selectOption('#eEvery', every); }
  if (until) { await sara.locator('#eUntilBox:visible').waitFor(); await sara.fill('#eUntil', until); }
};
await addReminder(RM.bday, '09:00', '', '');
await sara.click('#eSave'); await sleep(500);
await addReminder(RM.call, '', '', '');
await sara.click('#eSave'); await sleep(500);
await addReminder(RM.med, '19:00', '15', '20:00');
await sara.locator('#eShare .chip').first().click();
await sara.evaluate(() => document.activeElement && document.activeElement.blur());
await sara.locator('#eShareBox').evaluate(e => e.scrollIntoView({ block: 'end' })); await sleep(400);
await shot(sara, 'remind-edit');
await sara.click('#eSave'); await itemRow(sara, RM.med).locator('.r-with').waitFor(); await sleep(4600);   // the short message fades first
await sara.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
await shot(sara, 'remind');
await sara.click('#pageBack'); await sleep(600); await switchList(sara, C.notebook); await sleep(600);   // back to the notebook the next shots use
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
await head(sara, '#mHist'); await shot(sara, 'activity');
// the user menu
await head(sara, '#mPlan'); await sara.click('#userBtn'); await shot(sara, 'usermenu');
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
// the budget's categories, then shared with Omar: who paid
await sara.locator('#budgetCats').evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(400);
await shot(sara, 'budget-cats');
// show one category: tap the biggest row of the chart (v112)
await sara.locator('#budgetCats .cl-row').first().click(); await sleep(500);
await sara.locator('#catFilter').evaluate(e => e.scrollIntoView({ block: 'start' })); await sara.evaluate(() => window.scrollBy(0, -120)); await sleep(400);
await shot(sara, 'budget-filter');
await sara.click('#catFilterClear'); await sleep(300);
await sara.evaluate(() => window.scrollTo(0, 0));
await sara.click('#shareBtn'); await sara.click('#shareNewBtn'); await sara.fill('#shareEmail', who.otherEmail); await sara.click('#shareSheet .role-opt[data-role="edit"]');
await sara.click('#shareAddBtn'); await sara.locator('#shareSheet .share-alert').waitFor(); await sleep(500);
if (await sara.locator('#shareSubBack').count()) await sara.click('#shareSubBack'); await sara.click('#shareBack'); await sleep(500);
// Split costs (its own kind since v99): shared with Omar, "Paid by" picked while adding, then who owes whom
const SP = lang === 'ar'
  ? { name: 'رحلة أبها', rows: [['فندق', '600', null], ['عشاء', '200', who.other], ['بنزين', '150', null]] }
  : { name: 'Trip to Abha', rows: [['Hotel', '600', null], ['Dinner', '200', who.other], ['Petrol', '150', null]] };
await sara.click('#newBtn'); await sara.click('#newSplitBtn');
await sara.fill('#lName', SP.name); await sara.fill('#lCurrency', C.budgetCurrency);
await sara.click('#lSave'); await sara.locator('#addExpenseBtn').waitFor();
await sara.click('#shareBtn'); await sara.click('#shareNewBtn'); await sara.fill('#shareEmail', who.otherEmail); await sara.click('#shareSheet .role-opt[data-role="edit"]');
await sara.click('#shareAddBtn'); await sara.locator('#shareSheet .share-alert').waitFor(); await sleep(500);
if (await sara.locator('#shareSubBack').count()) await sara.click('#shareSubBack'); await sara.click('#shareBack'); await sleep(500);
await sara.reload(); await sara.locator('#homeNewBtn').waitFor(); await switchList(sara, SP.name);
// each expense through "+ Add expense": what for, how much, who paid
async function addExpense(n, a, by){
  await sara.click('#addExpenseBtn'); await sara.locator('#expSheet:not(.hidden) #expPaid .chip').nth(1).waitFor();
  await sara.fill('#expName', n); await sara.fill('#expAmount', a);
  if (by) await sara.locator('#expPaid .chip', { hasText: by }).first().click();
}
for (const [n, a, by] of SP.rows){ await addExpense(n, a, by); await sara.click('#expSave'); await sleep(400); }
await sara.locator('#splitExpenses .sx-row').nth(SP.rows.length - 1).waitFor();
await sara.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
await shot(sara, 'split');
// adding the next one: the form, someone else paid
await addExpense(lang === 'ar' ? 'تاكسي' : 'Taxi', '80', who.other); await sleep(400);
await shot(sara, 'split-add');
await sara.click('#expCancel'); await sleep(300);
await sara.locator('#splitWho').evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(600);
await shot(sara, 'budget-paid');
// Omar paid Sara back: Settle fills in the payment
await sara.locator('#splitWho .sw-settle').first().click(); await sara.locator('#paySheet:not(.hidden)').waitFor(); await sleep(400);
await sara.evaluate(() => document.activeElement && document.activeElement.blur());
await shot(sara, 'split-pay');
await sara.click('#paySave'); await sara.locator('#splitWho .sw-settle').waitFor({ state: 'detached' }); await sleep(4800);   // the short message fades first
await sara.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
await shot(sara, 'split-paid');
await sara.evaluate(() => window.scrollTo(0, 0));

// a weight tracker: the new-tracker form (lose weight, kg, start and goal), then six weeks of weigh-ins
await sara.click('#newBtn'); await sara.click('#newWeightBtn');
await sara.click('.aim-pick .chip[data-aim="lose"]'); await sara.click('.unit-pick .chip[data-unit="kg"]');
await sara.fill('#lName', C.weight); await sara.fill('#lStart', C.weightStart); await sara.fill('#lGoal', C.weightGoal);
await sara.fill('#lDesc', C.weightDesc);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'newweight');
await sara.click('#lSave'); await sara.locator('#weightCard').waitFor();
await seedWeighIns(sara, C.weighIns);
await sara.locator('#main .weigh-in').nth(C.weighIns.length - 1).waitFor({ timeout: 15000 });
await sara.fill('#addInput', C.weighToday); await sara.press('#addInput', 'Enter');
await sara.locator('#main .weigh-in').nth(C.weighIns.length).waitFor(); await sleep(4600);   // the short message fades first
await sara.evaluate(() => document.activeElement.blur());
await sara.evaluate(() => window.scrollTo(0, 0)); await sleep(400);
await shot(sara, 'weight-top');
await sara.locator('#weightCard').evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 128)); await sleep(800);
await shot(sara, 'weight');
await sara.evaluate(() => window.scrollTo(0, 0));

// a money collection (v138): the new-collection form, then who paid how much and how, one still to pay
await sara.click('#newBtn'); await sara.click('#newCollectBtn');
await sara.fill('#lName', C.collect); await sara.fill('#lGoalAmt', C.collectGoal); await sara.fill('#lEach', C.collectEach); await sara.fill('#lCurrency', C.collectCurrency);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'newcollect');
await sara.click('#lSave'); await sara.locator('#addPayerBtn').waitFor();
for (const [i, [name, amount, how, bank, toBank, paid]] of C.payers.entries()){
  await sara.click('#addPayerBtn'); await sara.locator('#colSheet:not(.hidden)').waitFor();
  await sara.fill('#colName', name); await sara.fill('#colAmount', amount);
  await sara.click(`#colHow .chip[data-method="${how}"]`); if (bank) await sara.selectOption('#colBankSel', { label: bank }); if (toBank) await sara.selectOption('#colToBankSel', { label: toBank });
  await sara.click(`#colPaid .chip[data-paid="${paid}"]`);
  // the form, filled in for a bank transfer
  if (i === 0){ await sara.evaluate(() => document.activeElement.blur()); await shot(sara, 'collect-add'); }
  await sara.click('#colSave'); await sleep(300);
}
await sleep(4600);   // the short message fades first
await sara.evaluate(() => window.scrollTo(0, 0)); await sleep(400);
await shot(sara, 'collect-top');
await sara.locator('#collectCard').evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 128)); await sleep(800);
await shot(sara, 'collect');
await sara.evaluate(() => window.scrollTo(0, 0));

// a savings circle (v158): the people and their turns before it starts, then the second round, part paid
await sara.click('#newBtn'); await sara.click('#newCircleBtn');
await sara.fill('#lName', C.circle); await sara.fill('#lEach', C.circleEach); await sara.fill('#lCurrency', C.collectCurrency);
await sara.click('#lSave'); await sara.locator('#addMemberBtn').waitFor();
for (const name of C.circlePeople){
  await sara.click('#addMemberBtn'); await sara.fill('#cirName', name); await sara.click('#cirSave');
  await sara.locator('#circleTurns .ci-turn', { hasText: name }).waitFor();
}
await sleep(4600);   // the short message fades first
await sara.locator('#circleCard').evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 128)); await sleep(800);
await shot(sara, 'circle-setup');
await sara.click('#circleStart');
for (let i = 0; i < C.circlePeople.length; i++){ await sara.locator('#circleWaiting .col-mark').first().click(); await sleep(150); }
await sara.click('#circleGive'); await sara.locator('#circleCard[data-round="2"]').waitFor();
for (let i = 0; i < 2; i++){ await sara.locator('#circleWaiting .col-mark').first().click(); await sleep(150); }
await sleep(4600);
await sara.locator('#circleCard').evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 128)); await sleep(800);
await shot(sara, 'circle');
await sara.evaluate(() => window.scrollTo(0, 0));

// contacts (v176: + New > Contact opens the form at once; v179: the people show in My pocket itself): the form filled in with a photo of the card, the A to Z list, then a person's page
for (const [i, c] of C.people.entries()){
  if (i === 0){ await sara.click('#newBtn'); await sara.click('#newContactsBtn'); } else await sara.click('#homeKindAdd');
  await sara.locator('#conSheet:not(.hidden)').waitFor();
  if (i === 0){
    await pick(sara, () => sara.click('#conGal'), await makePhoto(browser, 'card-' + lang));
    await sara.locator('.ct-picked[data-side="front"]').waitFor({ timeout: 15000 });
    await sara.fill('#conEmail', c.email);
  }
  await sara.fill('#conName', c.name); await sara.fill('#conJob', c.job); await sara.fill('#conCompany', c.company); await sara.fill('#conPhone', c.phone);
  if (i === 0){ await sara.locator('#conSheet .con-box').evaluate(e => { document.activeElement.blur(); e.scrollTop = 0; }); await shot(sara, 'newcontact'); await sara.click('#conMore'); await sara.fill('#conAddress', c.address); }
  await sara.click('#conSave'); await sara.locator('.ct-row', { hasText: c.name }).waitFor(); await sleep(400);
}
await sara.locator('.ct-row .ct-thumb').first().waitFor({ timeout: 15000 }); await sleep(4600);   // the short message fades first
await sara.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); }); await sleep(400);
await shot(sara, 'contacts');
await sara.locator('.ct-row', { hasText: C.people[0].name }).locator('.ct-open').click(); await sara.locator('#contactInfo').waitFor();
await sara.locator('.ct-pic img[src^="blob:"]').first().waitFor({ timeout: 15000 }); await sara.evaluate(() => window.scrollTo(0, 0));
await shot(sara, 'contact');
await sara.click('#contactBack'); await sara.locator('#contactList').waitFor();

// My pocket (the home page): every list, notebook and budget with its progress, who it's shared with and when it was made
await sara.click('.home-filter .chip[data-filter="all"]'); await sara.locator('body.home .home-row').nth(3).waitFor(); await sleep(900);
await shot(sara, 'home');
await sara.fill('#homeSearch', X.search); await sleep(1500);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'home-search');
await sara.fill('#homeSearch', ''); await sleep(300);
await sara.click('.home-filter .chip[data-filter="budget"]'); await sleep(300); await shot(sara, 'home-kind');
await sara.click('.home-filter .chip[data-filter="all"]'); await sleep(300);
// the View menu, then My pocket as cards; back to the usual rows after
await sara.click('#homeViewBtn'); await sara.locator('#viewSheet .vw-lay').first().waitFor();
await sara.click('#viewSheet .vw-lay[data-layout="cards"]'); await sleep(400);
await shot(sara, 'view-menu');
await sara.click('#viewDone'); await sara.locator('.home-row.lay-cards').first().waitFor(); await sleep(600);
await shot(sara, 'home-cards');
await sara.click('#homeViewBtn'); await sara.click('#viewReset'); await sara.click('#viewDone'); await sleep(400);
// Omar's My pocket: what Sara shared with him, in "Shared with you"
await omar.locator('.person[data-uid]').first().click(); await sleep(800);
await omar.locator('#homeBtn').click({ timeout: 2000 }).catch(() => {});
await omar.locator('body.home .home-row.shared').first().waitFor(); await sleep(900);
await shot(omar, 'omar-home');

// a recipe pasted into a new shopping list
await sara.click('#homeBtn', { timeout: 2000 }).catch(() => {}); await sara.locator('#homeNewBtn').waitFor();
await sara.click('#homeNewBtn'); await sara.click('#newListBtn'); await sara.fill('#lName', X.recipeList); await sara.click('#lSave');
await sara.locator('#listSearchBtn.on', { hasText: X.recipeList }).waitFor(); await sleep(4800);   // the short message fades first
await sara.click('#recipeBtn'); await sara.fill('#recipeText', X.recipe);
await sara.locator('.recipe-row').nth(3).waitFor();
await sara.locator('.recipe-row', { hasText: X.have }).locator('input').uncheck();
await sara.evaluate(() => document.activeElement.blur());
await sara.locator('#recipeAdd').scrollIntoViewIfNeeded();
await shot(sara, 'recipe');
await sara.click('#recipeAdd'); await sleep(600);
// saved as a template, offered under + New › List
await sara.click('#editListBtn'); await sara.click('#lTplSave'); await sleep(4800);   // the short message fades first
await sara.keyboard.press('Escape'); await sleep(300);
await sara.click('#newBtn'); await sara.click('#newListBtn'); await sara.locator('.tpl-pick .chip').first().waitFor();
await sara.locator('.tpl-pick .chip').first().click(); await sleep(400);
await sara.evaluate(() => document.activeElement.blur());
await shot(sara, 'template');
await sara.keyboard.press('Escape'); await sleep(300);
await sara.locator('#listSheet').evaluate(e => e.remove()).catch(() => {});
// a packing list with two attachments (v163): a PDF and a photo
const F = lang === 'ar'
  ? { list: 'شنطة السفر', items: ['جوازات السفر', 'واقي الشمس', 'شاحن الجوال', 'قمصان ٤'], pdf: 'تذاكر الطيران.pdf' }
  : { list: 'Trip to the coast', items: ['passports', 'sun cream', 'phone charger', '4 t-shirts'], pdf: 'Flight tickets.pdf' };
await sara.click('#newBtn'); await sara.click('#newListBtn'); await sara.click('.type-pick .chip[data-type="packing"]');
await sara.fill('#lName', F.list); await sara.click('#lSave'); await sara.locator('#listSearchBtn.on', { hasText: F.list }).waitFor();
for (const it of F.items){ await sara.fill('#addInput', it); await sara.press('#addInput', 'Enter'); await sleep(250); }
await sara.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); }); await sleep(400);
await sara.click('#fileAdd'); await pick(sara, () => sara.click('#fileDoc'), { name: F.pdf, mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(700_000, 65)]) });
await sara.locator('#files .at-tile[data-file]').first().waitFor({ timeout: 15000 });
await sara.click('#fileAdd'); await pick(sara, () => sara.click('#filePhoto'), await makePhoto(browser, 'beach'));
await sara.locator('#files .at-tile[data-file] img').waitFor({ timeout: 15000 }); await sleep(4800);   // the short message fades first
await sara.evaluate(() => window.scrollTo(0, 0));
await shot(sara, 'files');
// archive the to-do list from My pocket, then the Archived view
await sara.click('#homeBtn'); await sara.locator('body.home .home-row').first().waitFor(); await sleep(500);
await sara.locator('.home-row', { hasText: X.todo }).first().locator('.home-edit').click();
await sara.locator('#lArchive').waitFor(); await sara.locator('#lArchive').scrollIntoViewIfNeeded();
await shot(sara, 'archive');
await sara.click('#lArchive'); await sara.locator('body.home').waitFor(); await sleep(4500);   // the short message fades first
await sara.click('.home-filter .chip[data-filter="archived"]'); await sara.locator('.home-row.archived').first().waitFor(); await sleep(500);
await shot(sara, 'archived');
await sara.click('.home-filter .chip[data-filter="all"]').catch(() => {});

// the app colour: Ocean picked in the account menu
await sara.click('#userBtn'); await sara.click('#uColor'); await sara.locator('#userSheet .theme-swatch').first().waitFor();
await sara.click('#userSheet .theme-swatch[data-theme="ocean"]');
await shot(sara, 'theme');
await sara.evaluate(() => window.TickwiseThemes.set('indigo'));

await browser.close();
console.log('shots saved to', path.relative(process.cwd(), out));
