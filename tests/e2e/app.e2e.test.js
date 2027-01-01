// Browser tests: the real app in Chromium against a running server (in-memory data).
//   cd server && Auth__AttemptsPerMinute=1000 Admin__Emails=admin@example.com Email__Host=127.0.0.1 Email__Port=2525 Email__Tls=false dotnet run    # http://localhost:5080; the tests sign up ~40 people, more than the usual 20 a minute
//   npm run test:e2e
// Set APP_URL to test another server. Each test signs up its own people, so tests don't share data.
// Case ids match the "Tickwise — Test Cases" list, tests/TEST-CASES.md (re-write it with node tools/test-cases.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium, BASE, phone, register, openShared, switchList, sleep } from '../../tools/demo-video/app-harness.js';
import { mailCatcher } from './mail-catcher.js';
import { zip } from '../../scripts/xlsx.js';

let browser, mail;
before(async () => {
  mail = await mailCatcher();
  const ok = await fetch(BASE + '/').then(r => r.ok).catch(() => false);
  if (!ok) throw new Error(`No app at ${BASE}. Start it first: cd server && Auth__AttemptsPerMinute=1000 dotnet run`);
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await mail?.close(); });

const run = Date.now().toString(36);
let n = 0;
const email = who => `${who}.${run}.${++n}@example.com`;
// a new account starts with no lists or notebooks; pass list: 'Name' to make a shopping list first
async function person(name, { lang = 'en', list = null } = {}){
  const p = await phone(browser, { lang });
  const mail = email(name.split(' ')[0].toLowerCase());
  await p.goto(BASE + '/');
  await register(p, name, mail);
  if (list) await newList(p, list);
  return Object.assign(p, { email: mail, who: name });
}
async function newList(p, name, type = 'shopping'){
  await openNew(p); await p.click('#newListBtn');
  await p.click(`.type-pick .chip[data-type="${type}"]`); await p.fill('#lName', name); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: name }).waitFor();
  await p.locator('#addInput').waitFor();
}
// signed in and in the app (its empty home is also there behind the welcome screen, so look at that screen)
const inApp = async p => { await p.locator('#auth.hidden').waitFor({ state: 'attached' }); await p.locator('#userBtn').waitFor(); };
const close = async (...ps) => { for (const p of ps) await p.context().close(); };
// the + New menu: the tab-row button, or the big Create button when there is nothing yet
const openNew = p => p.locator('#newBtn:visible, #createFirstList:visible, #homeNewBtn:visible').first().click();
const text = (p, sel) => p.locator(sel).innerText();
async function addItems(p, list){ for (const it of list){ await p.fill('#addInput', it); await p.press('#addInput', 'Enter'); await sleep(150); } }
const item = (p, name) => p.locator('#main .item').filter({ hasText: new RegExp(name, 'i') }).first();
async function newNotebook(p, name){
  await openNew(p); await p.click('#newNotebookBtn');
  await p.fill('#lName', name); await p.click('#lSave');
  await p.locator('#newNoteBtn').waitFor();
}
async function writeNote(p, title, body){
  await p.click('#newNoteBtn'); await p.fill('#nTitle', title); await p.fill('#nBody', body);
  await p.locator('#nState', { hasText: /Saved|تم الحفظ/ }).waitFor({ timeout: 10000 });
  await p.click('#nBack');
}
// Sharing (v141): People | My things tabs; "+ Share with someone" opens who / what / what they can do
async function openShareNew(p){
  await p.click('#shareBtn');
  if (await p.locator('#shareSubBack').count()) await p.click('#shareSubBack');
  await p.click('#shareNewBtn'); await p.locator('#shareEmail').waitFor();
}
async function share(p, mail, { role = 'edit', open = null } = {}){
  await openShareNew(p);
  await p.fill('#shareEmail', mail);
  if (open) for (const name of open){ const b = p.locator('#sharePick .pick', { hasText: name }); if (!(await b.getAttribute('class')).includes('on')) await b.click(); }
  await p.click(`#shareSheet .role-opt[data-role="${role}"]`);
  await p.click('#shareAddBtn');
  await p.locator('#shareSheet .share-alert').waitFor();
}
// a sub-page's ‹ goes back to the tabs; the page's own ‹ closes Sharing
// The panel draws itself again when the server confirms a share, which can swap the ‹ button for a new one (or the
// sub-page's ‹) mid-click; so press whichever ‹ is there until Sharing has closed
const closeShare = async p => {
  for (let i = 0; i < 8 && await p.locator('#shareSheet').count(); i++){
    await p.locator('#shareSubBack, #shareBack').first().click({ timeout: 3000 }).catch(() => {});
    await sleep(150);
  }
  await p.locator('#shareSheet').waitFor({ state: 'detached', timeout: 5000 });
};

// ---- welcome and accounts ----
test('WEL-01 welcome screen: a short intro and sixteen short features, notebooks, budgets, split costs, the weight tracker, money collections, savings circles, reminders, contacts, photos and My pocket among them', async () => {
  const p = await phone(browser); await p.goto(BASE + '/');
  await p.locator('#auth:not(.hidden)').waitFor();
  assert.equal(await p.locator('#auth .feature').count(), 16);
  assert.match(await text(p, '#auth .features'), /Weight tracker[\s\S]*Collect money[\s\S]*who hasn’t paid yet[\s\S]*Savings circle[\s\S]*Reminders/);
  assert.match(await text(p, '#auth .features'), /Budgets[\s\S]*Split costs[\s\S]*get money back or owe[\s\S]*Weight tracker[\s\S]*how much is left to your goal/);
  assert.equal(await p.locator('#auth .feature svg.ic-scale').count(), 1);
  assert.match(await text(p, '#auth .features'), /Notebooks[\s\S]*headings, bullets, checklists, bold words and colours/);
  assert.match(await text(p, '#auth .features'), /Split costs[\s\S]*who paid and who it’s for/);
  assert.match(await text(p, '#auth .features'), /Reminders[\s\S]*again every 15 minutes[\s\S]*Photos/);
  assert.match(await text(p, '#auth .features'), /2 kg rice[\s\S]*recipe[\s\S]*template/);
  assert.match(await text(p, '#auth .features'), /Archive/);
  assert.match(await text(p, '#auth .features'), /Budgets/);
  assert.match(await text(p, '#auth .features'), /My pocket, your way[\s\S]*grid, cards, shelves/);
  assert.match(await text(p, '#auth .hero'), /Lists, notes, budgets, split costs, a weight tracker, money collections, savings circles and contacts you share/);
  assert.match(await text(p, '#auth .features'), /Contacts[\s\S]*business card/);
  assert.match(await p.getAttribute('#auth .hero .logo', 'src'), /icons\/theme-ocean\.svg\?v=187$/);
  await close(p);
});

test('WEL-02 welcome screen switches to Arabic, right to left', async () => {
  const p = await phone(browser); await p.goto(BASE + '/');
  await p.click('#landLang'); await p.locator('#auth:not(.hidden)').waitFor();
  assert.equal(await p.evaluate(() => document.documentElement.dir), 'rtl');
  assert.match(await text(p, '#auth .features'), /دفاتر ملاحظات/);
  assert.match(await text(p, '#heroSignin'), /لدي حساب بالفعل/);
  await close(p);
});

test('WEL-03 "Get started" opens sign-up and "I already have an account" opens sign-in', async () => {
  const p = await phone(browser); await p.goto(BASE + '/');
  await p.locator('#auth:not(.hidden)').waitFor();
  await p.click('#heroSignin');
  assert.equal((await text(p, '#aGo')).trim(), 'Sign in');
  assert.equal(await p.locator('#nameWrap').isVisible(), false);
  await p.click('#heroCta');
  assert.equal((await text(p, '#aGo')).trim(), 'Register');
  assert.equal(await p.locator('#nameWrap').isVisible(), true);
  await close(p);
});

test('AUTH-01 sign-up refuses a short name and mismatched passwords', async () => {
  const p = await phone(browser); await p.goto(BASE + '/');
  await p.click('#heroCta');
  await p.fill('#aName', 'Al'); await p.fill('#aEmail', email('al')); await p.fill('#aPass', 'secret123'); await p.fill('#aPass2', 'secret123');
  await p.click('#aGo'); assert.match(await text(p, '#aErr'), /at least 3 letters/);
  await p.fill('#aName', 'Alia'); await p.fill('#aPass2', 'secret124');
  await p.click('#aGo'); assert.match(await text(p, '#aErr'), /don’t match/);
  await close(p);
});

test('AUTH-03 sign-up needs the Terms ticked; the links open the terms page; sign-in has no box', async () => {
  const p = await phone(browser); await p.goto(BASE + '/');
  await p.click('#heroCta');
  await p.fill('#aName', 'Tala'); await p.fill('#aEmail', email('tala')); await p.fill('#aPass', 'secret123'); await p.fill('#aPass2', 'secret123');
  assert.equal(await p.isChecked('#aTerms'), false);
  await p.click('#aGo'); assert.match(await text(p, '#aErr'), /tick the box/);
  assert.equal(await p.locator('#auth').isVisible(), true);
  // both links open the terms page in a new tab, so the form stays filled in
  const [terms] = await Promise.all([p.context().waitForEvent('page'), p.click('#aTermsLbl a >> nth=0')]);
  await terms.waitForLoadState();
  assert.match(await terms.locator('#doc h1').innerText(), /Terms of use/);
  assert.equal(await terms.locator('#privacy').isVisible(), true);
  await terms.close();
  assert.equal(await p.inputValue('#aName'), 'Tala');
  await p.click('#aSwitch .linkbtn');
  assert.equal(await p.locator('#termsWrap').isVisible(), false);
  await p.click('#aSwitch .linkbtn');
  await p.check('#aTerms'); await p.click('#aGo');
  await p.locator('#auth.hidden').waitFor({ state: 'attached' });
  await close(p);
});

test('AUTH-04 the terms page and sign-up box in Arabic', async () => {
  const p = await phone(browser, { lang: 'ar' }); await p.goto(BASE + '/');
  assert.match(await text(p, '#aTermsLbl'), /أوافق على شروط الاستخدام/);
  assert.match(await p.getAttribute('#aTermsLbl a >> nth=0', 'href'), /terms\/\?lang=ar/);
  await p.goto(BASE + '/terms/?lang=ar');
  assert.equal(await p.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await p.locator('#doc h1').innerText(), 'شروط الاستخدام والخصوصية');
  assert.match(await p.locator('#privacy h2').innerText(), /ملاحظة الخصوصية/);
  await close(p);
});

test('AUTH-02 sign out, then sign in again; a wrong password is refused', async () => {
  const p = await person('Nora Saleh');
  await p.click('#userBtn'); await p.click('#uSignOut');
  await p.locator('#auth:not(.hidden)').waitFor();
  await p.click('#heroCta');
  if ((await text(p, '#aGo')).trim() !== 'Sign in') await p.click('#aSwitch .linkbtn');
  await p.fill('#aEmail', p.email); await p.fill('#aPass', 'wrong-pass'); await p.click('#aGo');
  await p.locator('#aErr.auth-alert.err', { hasText: /incorrect/ }).waitFor();
  // the message sits above the button, and both fields are marked until the person types again
  assert.equal(await p.locator('#aErr + #aGo').count(), 1);
  assert.equal(await p.locator('#aEmail.bad[aria-invalid="true"], #aPass.bad[aria-invalid="true"]').count(), 2);
  await p.fill('#aPass', 'secret123');
  assert.equal(await p.locator('#aErr').isHidden(), true);
  assert.equal(await p.locator('.authcard input.bad').count(), 0);
  await p.click('#aGo');
  await p.locator('#auth.hidden').waitFor({ state: 'attached' });
  assert.match(await text(p, '#userBtn'), /Nora/);
  await close(p);
});

test('AUTH-06 "Forgot password?" emails a link from tickwise@incodiya.com; it opens a page of its own to choose a new password, which signs in', async () => {
  const p = await person('Nada');
  await p.evaluate(() => localStorage.clear()); await p.goto(BASE + '/');
  await p.click('#heroSignin'); await p.fill('#aEmail', p.email);
  await p.locator('#aSwitch .linkbtn', { hasText: 'Forgot password?' }).click();
  await p.locator('#aErr', { hasText: 'Check your email for a reset link.' }).waitFor();
  const m = await mail.to(p.email);
  assert.equal(m.from, 'tickwise@incodiya.com');
  const code = m.text.match(/\/new-password\/\?reset=([\w%.~-]+)/)[1];
  await p.goto(BASE + '/new-password/?reset=' + code);
  await p.locator('#npForm h1', { hasText: 'Choose a new password' }).waitFor();
  // a page of its own: nothing of the welcome screen, no scrolling on a phone, and the code is out of the address
  assert.equal(await p.locator('#auth, .features').count(), 0);
  assert.ok(await p.locator('#npSave').evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  assert.equal(new URL(p.url()).search, '');
  // the ticks fill in while typing
  await p.fill('#npPass', 'short'); assert.equal(await p.locator('.np-rules .ok').count(), 0);
  await p.fill('#npPass', 'brand-new1'); await p.locator('#npLen.ok').waitFor();
  await p.fill('#npPass2', 'brand-new2'); assert.equal(await p.locator('#npSame.ok').count(), 0);
  await p.click('#npSave'); await p.locator('#npErr', { hasText: 'match' }).waitFor();
  await p.locator('.np-eye').first().click(); assert.equal(await p.getAttribute('#npPass2', 'type'), 'text');
  await p.fill('#npPass2', 'brand-new1'); await p.locator('#npSame.ok').waitFor();
  await p.click('#npSave');
  await p.locator('#npEnd', { hasText: 'you’re signed in' }).waitFor();
  await p.click('#npEndGo'); await inApp(p);   // straight into the app
  // the new password is the one that counts
  await p.click('#userBtn'); await p.click('#uSignOut'); await p.locator('#auth:not(.hidden)').waitFor();
  await p.goto(BASE + '/?signin');
  await p.fill('#aEmail', p.email); await p.fill('#aPass', 'brand-new1'); await p.click('#aGo');
  await inApp(p);
  // the link works once; opened again it says so before anything is typed, and sends a new one from there
  // (an email from before v154 opens the app, which passes it on)
  await p.goto(BASE + '/?reset=' + code);
  await p.waitForURL('**/new-password/');
  await p.locator('#npEnd', { hasText: 'This link no longer works' }).waitFor();
  assert.equal(await p.locator('#npForm').isVisible(), false);
  assert.equal(await p.inputValue('#npMail'), p.email);
  await p.click('#npSend');
  await p.locator('#npEnd', { hasText: 'Check your email' }).waitFor();
  const again = await mail.to(p.email, 2);
  await p.goto(BASE + '/new-password/?reset=' + again.text.match(/\/new-password\/\?reset=([\w%.~-]+)/)[1]);
  await p.locator('#npForm', { hasText: p.email }).waitFor();
  await close(p);
});

test('AUTH-07 the new password page in Arabic, and without a link', async () => {
  const s = await person('Rima');
  await fetch(BASE + '/api/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: s.email, lang: 'ar' }) });
  const code = (await mail.to(s.email)).text.match(/\/new-password\/\?reset=([\w%.~-]+)/)[1];
  const p = await phone(browser, { lang: 'ar' });
  await p.goto(BASE + '/new-password/?reset=' + code);
  await p.locator('#npForm h1', { hasText: 'اختر كلمة مرور جديدة' }).waitFor();
  assert.equal(await p.evaluate(() => document.documentElement.dir), 'rtl');
  await p.click('#npLang');   // switching the language keeps the link
  await p.locator('#npForm h1', { hasText: 'Choose a new password' }).waitFor();
  const q = await phone(browser);
  await q.goto(BASE + '/new-password/');
  await q.locator('#npEnd', { hasText: 'This link no longer works' }).waitFor();
  assert.equal(await q.locator('#npForm').isVisible(), false);
  await q.click('#npSend'); await q.locator('#npMailErr', { hasText: 'valid email' }).waitFor();
  await close(s, p, q);
});

test('AUTH-08 "Change password" in the account menu: current password, then the new one; this phone stays signed in, the others don\'t', async () => {
  const p = await person('Salma', { list: 'Groceries' });
  const other = await phone(browser);
  await other.goto(BASE + '/?signin');
  await other.fill('#aEmail', p.email); await other.fill('#aPass', 'secret123'); await other.click('#aGo');
  await other.locator('.home-row', { hasText: 'Groceries' }).waitFor();
  await p.click('#userBtn'); await p.click('#uReset');
  await p.click('#pwSave'); await p.locator('#pwMsg', { hasText: 'type your current password' }).waitFor();
  const type = async (now, next, again) => { await p.fill('#pwNow', now); await p.fill('#pwNew', next); await p.fill('#pwNew2', again); await p.click('#pwSave'); };
  await type('secret123', 'brand-new1', 'brand-new2'); await p.locator('#pwMsg', { hasText: 'match' }).waitFor();
  await type('secret123', 'secret123', 'secret123'); await p.locator('#pwMsg', { hasText: 'already have' }).waitFor();
  await type('wrong-one', 'brand-new1', 'brand-new1'); await p.locator('#pwMsg', { hasText: 'isn’t your current password' }).waitFor();
  assert.equal(await p.inputValue('#pwNew'), 'brand-new1');   // only the wrong one has to be typed again
  // forgot it: a link by email, said right there
  await p.click('#pwMail'); await p.locator('#pwMsg.ok', { hasText: p.email }).waitFor();
  assert.match((await mail.to(p.email)).text, /new-password/);
  await p.fill('#pwNow', 'secret123'); await p.click('#pwSave');
  await p.locator('#userSheet .umsg', { hasText: 'Your password is changed' }).waitFor();
  await p.reload(); await p.locator('.home-row', { hasText: 'Groceries' }).waitFor();   // still signed in
  // signed out: the app may notice first and reload by itself, which cancels this reload; either way it ends on the sign-in screen
  await other.reload().catch(() => {}); await other.locator('#auth:not(.hidden)').waitFor();
  await other.waitForLoadState();
  await other.goto(BASE + '/?signin');
  await other.fill('#aEmail', p.email); await other.fill('#aPass', 'secret123'); await other.click('#aGo');
  await other.locator('#aErr', { hasText: 'incorrect' }).waitFor();
  await other.fill('#aPass', 'brand-new1'); await other.click('#aGo');
  await other.locator('.home-row', { hasText: 'Groceries' }).waitFor();
  await close(p, other);
});

test('AUTH-05 signing in or opening the app never shows a made-up "Main list" before the person\'s own lists arrive', async () => {
  const p = await person('Omar Haddad', { list: 'Weekend' });
  // note every time "Main list" shows anywhere on the page, however briefly
  await p.addInitScript(() => {
    window.__sawMain = 0;
    const look = () => { if (document.body && /Main list/.test(document.body.innerText)) window.__sawMain++; };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await p.click('#userBtn'); await p.click('#uSignOut');
  await p.locator('#auth:not(.hidden)').waitFor();
  await p.reload();
  await p.locator('#auth:not(.hidden)').waitFor();
  await p.click('#heroSignin');
  await p.fill('#aEmail', p.email); await p.fill('#aPass', 'secret123'); await p.click('#aGo');
  await p.locator('#main .home-row', { hasText: 'Weekend' }).waitFor();
  await sleep(500);
  assert.equal(await p.evaluate(() => window.__sawMain), 0);
  // opening the app again, signed in
  await p.reload();
  await p.locator('#main .home-row', { hasText: 'Weekend' }).waitFor();
  await sleep(500);
  assert.equal(await p.evaluate(() => window.__sawMain), 0);
  await close(p);
});

// ---- lists ----
test('ITEM-01 quantity and description are read from what you type, and items get sections', async () => {
  const p = await person('Sami Odeh', { list: 'Groceries' });
  await addItems(p, ['2 milk - full fat', 'tomatoes']);
  const milk = item(p, 'milk');
  assert.match(await milk.innerText(), /full fat/);
  assert.equal((await milk.locator('.qty span').innerText()).trim(), '2');
  assert.match(await text(p, '#main'), /Dairy & Eggs[\s\S]*Milk|Fruit & Veg[\s\S]*Tomatoes/);
  await milk.locator('.qty button', { hasText: '+' }).click();
  await p.locator('#main .item', { hasText: /milk/i }).locator('.qty span', { hasText: '3' }).waitFor();
  await close(p);
});

test('ITEM-03 units: "2 kg rice" shows 2 kg, + adds 1 kg, grams step by 100, the edit sheet changes amount and unit, History keeps it', async () => {
  const p = await person('Maya Fares', { list: 'Groceries' });
  await addItems(p, ['2 kg rice', 'cheese 500g']);
  const rice = () => item(p, 'rice'), cheese = () => item(p, 'cheese');
  assert.equal((await rice().locator('.qty span').innerText()).trim(), '2 kg');
  await rice().locator('.qty button', { hasText: '+' }).click();
  await rice().locator('.qty span', { hasText: '3 kg' }).waitFor();
  await cheese().locator('.qty button', { hasText: '+' }).click();
  await cheese().locator('.qty span', { hasText: '600 g' }).waitFor();
  await addItems(p, ['1 kg rice']);   // the same unit adds up
  await rice().locator('.qty span', { hasText: '4 kg' }).waitFor();
  await rice().locator('.body').click();
  await p.locator('#eQtyBox:not(.hidden)').waitFor();
  assert.equal(await p.inputValue('#eQty'), '4'); assert.equal(await p.inputValue('#eUnit'), 'kg');
  await p.fill('#eQty', '1,5'); await p.selectOption('#eUnit', 'bag'); await p.click('#eSave');
  await rice().locator('.qty span', { hasText: '1.5 bags' }).waitFor();
  await p.click('#mTick');
  assert.match(await rice().locator('.badge').innerText(), /1\.5 bags/);
  await rice().locator('.check').click(); await sleep(400);
  await p.click('#mHist');
  await p.locator('#main .trip summary').first().click();
  await p.locator('#main .hrow', { hasText: 'Rice 1.5 bags' }).waitFor();
  await p.reload(); await p.locator('body.home').waitFor(); await switchList(p, 'Groceries'); await p.click('#mPlan');
  await cheese().locator('.qty span', { hasText: '600 g' }).waitFor();   // kept on the server
  await close(p);
});

test('REPEAT-01 a weekly item waits under Coming back once ticked, then is back on the list a week later; History keeps it', async () => {
  const p = await person('Hala Nasser', { list: 'Groceries' });
  await addItems(p, ['milk', 'bread']);
  await item(p, 'milk').locator('.body').click();
  await p.selectOption('#eRepeat', 'week'); await p.click('#eSave');
  await item(p, 'milk').locator('.repeat', { hasText: 'Every week' }).waitFor();
  await p.click('#mTick'); await item(p, 'milk').locator('.check').click(); await item(p, 'bread').locator('.check').click();
  await p.locator('#main .label', { hasText: 'Coming back (1)' }).waitFor();
  assert.match(await p.locator('.repeat-wait .item').innerText(), /Milk[\s\S]*Back /);
  await p.click('#main .clear');   // clearing the cart leaves the repeating item
  await p.locator('.repeat-wait .item', { hasText: 'Milk' }).waitFor(); await sleep(500);
  // a week later
  await p.clock.setFixedTime(new Date(Date.now() + 8 * 864e5));
  await p.reload(); await p.locator('body.home').waitFor(); await switchList(p, 'Groceries'); await p.click('#mPlan');
  await p.locator('#main .item:not(.done)', { hasText: 'Milk' }).waitFor({ timeout: 10000 });
  assert.equal(await p.locator('.repeat-wait').count(), 0);
  await p.click('#mHist'); await p.locator('#main .trip summary').first().click();
  await p.locator('#main .hrow', { hasText: 'Milk' }).waitFor();
  await close(p);
});

test('REPEAT-02 an item can repeat on chosen days of the week and comes back on the next of them', async () => {
  const p = await person('Laila Haddad', { list: 'Groceries' });
  await addItems(p, ['bread']);
  const today = new Date().getDay();
  await item(p, 'bread').locator('.body').click();
  assert.ok(await p.locator('#eRepeatDays').isHidden());
  await p.selectOption('#eRepeat', 'days');
  // today is picked to start with; pick Sunday and Wednesday instead
  assert.deepEqual(await p.locator('#eRepeatDays .chip.on').evaluateAll(b => b.map(x => +x.dataset.day)), [today]);
  assert.equal(await p.locator('#eRepeatDays .chip').count(), 7);
  assert.equal(await p.locator('#eRepeatDays .chip').first().getAttribute('data-day'), '1');   // the week starts on Monday in English
  for (const d of [0, 1, 2, 3, 4, 5, 6]){
    const chip = p.locator(`#eRepeatDays .chip[data-day="${d}"]`), want = d === 0 || d === 3;
    if ((await chip.getAttribute('aria-pressed') === 'true') !== want) await chip.click();
  }
  await p.click('#eSave');
  await item(p, 'bread').locator('.repeat', { hasText: 'Every Wed, Sun' }).waitFor();
  // opened again, the sheet shows the same days
  await item(p, 'bread').locator('.body').click();
  assert.equal(await p.inputValue('#eRepeat'), 'days');
  assert.deepEqual(await p.locator('#eRepeatDays .chip.on').evaluateAll(b => b.map(x => x.dataset.day)), ['3', '0']);
  await p.click('#eCancel');
  // ticked today, it waits for the next Sunday or Wednesday
  await p.click('#mTick'); await item(p, 'bread').locator('.check').click();
  await p.locator('.repeat-wait .item', { hasText: 'Bread' }).waitFor();
  const back = [1, 2, 3, 4, 5, 6, 7].find(n => [0, 3].includes((today + n) % 7));
  assert.match(await p.locator('.repeat-wait .item').innerText(), new RegExp('Back ' + (((today + back) % 7) === 0 ? 'Sun' : 'Wed')));
  await p.clock.setFixedTime(new Date(Date.now() + back * 864e5 + 60e3));
  await p.reload(); await p.locator('body.home').waitFor(); await switchList(p, 'Groceries'); await p.click('#mPlan');
  await p.locator('#main .item:not(.done)', { hasText: 'Bread' }).waitFor({ timeout: 10000 });
  await close(p);
});

test('TPL-01 save a list as a template, start a new list from it with the same items, then delete the template', async () => {
  const p = await person('Rami Khoury');
  await newList(p, 'Beach trip', 'packing');
  await addItems(p, ['sunscreen', '3 bottles of water', 'towel']);
  await p.click('#editListBtn'); await p.click('#lTplSave');
  await p.locator('#status', { hasText: 'saved as a template' }).waitFor();
  await openNew(p); await p.click('#newListBtn');
  await p.locator('.tpl-pick .chip', { hasText: 'Beach trip · 3' }).click();
  assert.equal(await p.inputValue('#lName'), 'Beach trip');
  assert.match(await p.locator('.type-pick .chip.on').getAttribute('data-type'), /packing/);
  await p.fill('#lName', 'Beach trip July'); await p.click('#lSave');
  await p.locator('#listSearchBtn.on', { hasText: 'Beach trip July' }).waitFor();
  for (const n of ['Sunscreen', 'Water', 'Towel']) await item(p, n).waitFor({ timeout: 10000 });
  assert.equal((await item(p, 'water').locator('.qty span').innerText()).trim(), '3 bottles');
  await openNew(p); await p.click('#newListBtn');
  await p.locator('.tpl-pick .chip', { hasText: 'Beach trip' }).click(); await p.click('.tpl-del');
  assert.equal(await p.locator('.tpl-pick').count(), 0);
  await close(p);
});

test('RECIPE-01 paste a recipe: its ingredients become items, and ones you have can be left out', async () => {
  const p = await person('Lina Odeh', { list: 'Groceries' });
  await p.click('#recipeBtn');
  await p.fill('#recipeText', 'Ingredients\n- 2 cups flour\n- 200 g butter, softened\n- 3 eggs\n- 1 tsp salt\nMethod\nMix it all');
  await p.locator('#recipeList .label', { hasText: '4 found' }).waitFor();
  await p.locator('.recipe-row', { hasText: 'Salt' }).locator('input').uncheck();
  assert.equal(await text(p, '#recipeAdd'), 'Add 3 to the list');
  await p.click('#recipeAdd');
  for (const n of ['Flour', 'Butter', 'Eggs']) await item(p, n).waitFor();
  assert.equal(await p.locator('#main .item', { hasText: 'Salt' }).count(), 0);
  assert.match(await item(p, 'flour').innerText(), /2 cups/);
  assert.equal((await item(p, 'butter').locator('.qty span').innerText()).trim(), '200 g');
  // pasting several lines in the add box offers them the same way
  await p.locator('#addInput').evaluate(el => { const d = new DataTransfer(); d.setData('text/plain', 'milk\nbread\n'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await p.locator('#recipeList .label', { hasText: '2 found' }).waitFor();
  await p.click('#recipeAdd');
  await item(p, 'bread').waitFor();
  await close(p);
});

test('OFF-01 items added offline show at once, wait on the phone with an Offline pill, and reach the other person once back online', async () => {
  const ann = await person('Noor Haddad', { list: 'Groceries' }), bob = await person('Faris Salem', { list: 'Mine' });
  await share(ann, bob.email, { role: 'edit' }); await closeShare(ann);
  await bob.reload(); await bob.locator('body.home').waitFor();
  await bob.locator('.home-row.shared', { hasText: 'Groceries' }).locator('.home-open').click();
  await ann.context().setOffline(true);
  await addItems(ann, ['2 kg rice', 'milk']);
  await item(ann, 'rice').waitFor(); await item(ann, 'milk').waitFor();
  await ann.locator('#syncPill.off', { hasText: /Offline · \d saved on this phone/ }).waitFor();
  await sleep(1500);
  assert.equal(await bob.locator('#main .item', { hasText: /rice/i }).count(), 0);   // not up yet
  await ann.context().setOffline(false);
  await ann.locator('#syncPill').waitFor({ state: 'detached', timeout: 20000 });
  await ann.locator('#status', { hasText: 'All changes sent' }).waitFor();
  await item(bob, 'rice').waitFor({ timeout: 15000 }); await item(bob, 'milk').waitFor();
  await close(ann, bob);
});

// a stand-in for Cloudflare in front of the app: `down` answers like it does when the server is off (its technical
// error 1033 page), `worker` puts our Cloudflare Worker in between, as on the real address
async function frontDoor(){
  const door = { down: false, worker: false };
  const origin = async req => door.down
    ? new Response('<h1>Error 1033</h1>Cloudflare Tunnel error', { status: 530, headers: { 'Content-Type': 'text/html' } })
    : fetch(BASE + new URL(req.url).pathname + new URL(req.url).search, { method: req.method, headers: { accept: req.headers.get('accept') || '*/*' }, redirect: 'manual' });
  const { default: worker } = await import('../../cloudflare/unavailable-page.js');
  const server = createServer(async (q, r) => {
    try {
      const h = new Headers(); for (const k of ['accept', 'sec-fetch-mode']) if (q.headers[k]) h.set(k, q.headers[k]);
      const req = new Request(door.url + q.url, { method: q.method, headers: h });
      let res;
      if (door.worker){   // the Worker's own fetch() goes to the origin
        const real = globalThis.fetch;
        globalThis.fetch = x => { globalThis.fetch = real; return origin(x); };
        const answer = worker.fetch(req);   // it calls fetch() at once, before anything else can run
        globalThis.fetch = real;
        res = await answer;
      } else res = await origin(req);
      const out = {}; for (const k of ['content-type', 'cache-control']) if (res.headers.get(k)) out[k] = res.headers.get(k);
      r.writeHead(res.status, out); r.end(Buffer.from(await res.arrayBuffer()));
    } catch (e) { r.writeHead(500); r.end(String(e)); }
  });
  await new Promise(ok => server.listen(0, 'localhost', ok));
  door.url = 'http://localhost:' + server.address().port;
  door.close = () => { server.closeAllConnections(); server.close(); };
  return door;
}

test('OFF-02 when Tickwise can’t be reached, a first-time visitor sees a friendly page in their language, and Tickwise opens by itself once it is back', async () => {
  const door = await frontDoor(); door.worker = true; door.down = true;
  try {
    for (const [lang, title] of [['en', 'Tickwise is taking a short break'], ['ar', 'تيك وايز في استراحة قصيرة']]){
      door.down = true;
      const p = await phone(browser, { lang });
      await p.clock.install();
      await p.goto(door.url + '/');
      await p.locator('h1', { hasText: title }).waitFor();
      assert.equal(await p.locator('html').getAttribute('dir'), lang === 'ar' ? 'rtl' : null);
      assert.doesNotMatch(await text(p, 'body'), /1033|cloudflare|error/i);
      await p.click('#again'); await p.locator('#again:enabled').waitFor();   // still away: the same page again
      door.down = false;
      await p.clock.fastForward(21000);
      await p.locator('#auth:not(.hidden)').waitFor();
      await close(p);
    }
  } finally { door.close(); }
});

test('OFF-03 someone who has opened Tickwise before gets the app or the friendly page, never the technical error, when it can’t be reached', async () => {
  const door = await frontDoor();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  try {
    const p = await ctx.newPage();
    await p.goto(door.url + '/');
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    door.down = true;
    await p.goto(door.url + '/');   // the app itself opens from the copy on the phone
    await p.locator('#auth').waitFor({ state: 'attached' });
    await p.goto(door.url + '/about/');   // pages that aren't kept on the phone
    await p.locator('h1', { hasText: 'Tickwise is taking a short break' }).waitFor();
    // phones clear kept files when they need room: then the app's copy is gone too
    await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
    await p.goto(door.url + '/');
    await p.locator('h1', { hasText: 'Tickwise is taking a short break' }).waitFor();
    door.down = false;
    await p.click('#again');
    await p.locator('#auth:not(.hidden)').waitFor();
  } finally { await ctx.close(); door.close(); }
});

test('ITEM-02 tap an item to edit its name and description', async () => {
  const p = await person('Rana Aziz', { list: 'Groceries' });
  await addItems(p, ['bread']);
  await item(p, 'bread').locator('.body').click();
  await p.fill('#eName', 'Brown bread'); await p.fill('#eNote', 'sliced'); await p.click('#eSave');
  await item(p, 'brown bread').filter({ hasText: 'sliced' }).waitFor();
  await close(p);
});

test('TICK-01 ticking in Shop mode moves items to the cart and fills the bar', async () => {
  const p = await person('Laila Haddad', { list: 'Groceries' });
  await addItems(p, ['eggs', 'rice']);
  await p.click('#mTick');
  await item(p, 'eggs').locator('.check').click();
  await p.locator('#main .item.done', { hasText: /eggs/i }).waitFor();
  assert.notEqual(await p.locator('#bar').evaluate(e => e.style.width), '0%');
  await close(p);
});

test('HIST-01 ticked items show in History and can be added again', async () => {
  const p = await person('Hadi Nasser', { list: 'Groceries' });
  await addItems(p, ['coffee']);
  await p.click('#mTick'); await item(p, 'coffee').locator('.check').click(); await sleep(400);
  await p.click('#mHist');
  await p.locator('#main', { hasText: /Coffee/ }).waitFor();
  await close(p);
});

// ---- + New menu ----
test('NEW-01 one + New button offers a list, a notebook, a budget, split costs, a weight tracker, a money collection, a savings circle, contacts or reminders', async () => {
  const p = await person('Yara Mansour');
  await openNew(p);
  await p.locator('#newSheet').waitFor();
  assert.equal(await p.locator('#newSheet .new-opt').count(), 9);
  assert.match(await text(p, '#newListBtn'), /List/); assert.match(await text(p, '#newNotebookBtn'), /Notebook/); assert.match(await text(p, '#newBudgetBtn'), /Budget/); assert.match(await text(p, '#newSplitBtn'), /Split costs/); assert.match(await text(p, '#newWeightBtn'), /Weight tracker/); assert.match(await text(p, '#newCollectBtn'), /Collect money/); assert.match(await text(p, '#newReminderBtn'), /Reminder/);
  assert.match(await text(p, '#newCircleBtn'), /Savings circle/); assert.match(await text(p, '#newContactsBtn'), /^Contact$/m);
  // v158: the menu never runs off the top of a small phone
  const full = p.viewportSize(); await p.setViewportSize({ width: 375, height: 600 });
  assert.ok(await p.locator('#newSheet .box').evaluate(b => b.getBoundingClientRect().top >= 0 && b.scrollHeight >= b.clientHeight)); await p.setViewportSize(full);
  await p.keyboard.press('Escape'); await p.locator('#newSheet').waitFor({ state: 'detached' });
  // the form puts the cursor in the name a moment after it opens, but never takes it from another box
  await openNew(p);
  assert.equal(await p.evaluate(async () => { document.querySelector('#newCircleBtn').click(); document.querySelector('#lEach').focus(); await new Promise(r => setTimeout(r, 400)); return document.activeElement.id; }), 'lEach');
  await close(p);
});

test('NEW-02 a to-do list gets its own sections, tick tab name and suggestions', async () => {
  const p = await person('Omar Khalil');
  await openNew(p); await p.click('#newListBtn');
  await p.click('.type-pick .chip[data-type="todo"]'); await p.fill('#lName', 'Weekend jobs'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'Weekend jobs' }).waitFor();
  // the tab can show before the mode buttons are relabelled for the new list type, so wait for the label
  await p.locator('#mTick', { hasText: /^\s*Do\s*$/ }).waitFor({ timeout: 5000 }).catch(() => {});
  assert.equal((await text(p, '#mTick')).trim(), 'Do');
  await close(p);
});

test('NEW-04 a new notebook stays open when a list read made before it arrives late', async () => {
  // On a slow phone network the list of lists can be read just before the new notebook is saved and
  // answered just after. That old answer used to make the app jump back to another list and say
  // "That list was deleted." Here the server sees the read first (the create waits 150 ms) and the
  // read's answer comes 600 ms late, after the create is done.
  const p = await person('Hala Nasser', { list: 'Groceries' });
  await p.context().route(/\/api\/act\/list\.create/, async r => { await sleep(150); await r.continue(); });
  await p.context().route(/\/api\/docs\?/, async r => { const res = await r.fetch(); await sleep(600); await r.fulfill({ response: res }); });
  await newNotebook(p, 'Ideas');
  await sleep(2500);
  assert.match(await text(p, '.ltab.on'), /Ideas/, 'the new notebook is still the open one');
  assert.equal(await p.locator('.ltab[data-list]', { hasText: 'Ideas' }).count(), 1, 'its tab shows once');
  assert.doesNotMatch(await text(p, '#status'), /deleted/);
  await close(p);
});

test('NEW-03 a second list or notebook with the same name is refused', async () => {
  const p = await person('Dana Fares');
  await newNotebook(p, 'Ideas');
  await openNew(p); await p.click('#newListBtn'); await p.fill('#lName', '  ideas '); await p.click('#lSave');
  await p.locator('#listSheet .lerr', { hasText: /already have a list or notebook/ }).waitFor();
  await close(p);
});

// ---- notebooks and history ----
test('NOTE-01 a note saves itself as you type and shows in the notebook', async () => {
  const p = await person('Mona Said');
  await newNotebook(p, 'Trip ideas');
  await writeNote(p, 'Packing list', 'Passports\nSun cream');
  const card = p.locator('.note-card', { hasText: 'Packing list' });
  assert.match(await card.innerText(), /Passports/);
  assert.equal((await text(p, '#title')).includes('Trip ideas'), true);
  assert.equal(await p.locator('#status').innerText(), '', 'the "is ready" hint goes once there is a note');
  await close(p);
});

test('NOTE-02 a note needs a title, and titles are unique in a notebook', async () => {
  const p = await person('Tala Amin');
  await newNotebook(p, 'Recipes');
  await p.click('#newNoteBtn'); await p.fill('#nBody', 'no title yet');
  await p.locator('#noteSheet', { hasText: /Add a title/ }).waitFor({ timeout: 8000 });
  await p.fill('#nTitle', 'Soup'); await p.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 8000 });
  await p.click('#nBack');
  await p.click('#newNoteBtn'); await p.fill('#nTitle', 'soup'); await p.fill('#nBody', 'again');
  await p.locator('#noteSheet', { hasText: /already a note called/ }).waitFor({ timeout: 8000 });
  await close(p);
});

test('NOTE-03 deleting a note asks first and logs it in History', async () => {
  const p = await person('Fadi Rami');
  await newNotebook(p, 'Work');
  await writeNote(p, 'Agenda', 'Budget');
  await p.locator('.note-card', { hasText: 'Agenda' }).click();
  await p.click('#nDel'); await p.click('#nDelYes');
  await p.locator('.note-card').waitFor({ state: 'detached' });
  await p.click('#mHist');
  await p.locator('#main .act-row', { hasText: /Deleted “Agenda”/ }).waitFor();
  await close(p);
});

test('NOTE-04 "Note deleted." and "Notebook deleted." show, then go away on their own', async () => {
  const p = await person('Hana Nasser');
  await newNotebook(p, 'Errands');
  await writeNote(p, 'Bank', 'Card');
  await p.locator('.note-card', { hasText: 'Bank' }).click();
  await p.click('#nDel'); await p.click('#nDelYes');
  assert.equal(await text(p, '#status'), 'Note deleted.');
  await p.locator('#status:empty').waitFor({ state: 'attached', timeout: 7000 });
  await p.click('#editListBtn'); await p.click('#lDel');
  assert.match(await text(p, '#listSheet .list-confirm'), /all its notes/);
  assert.equal((await text(p, '#lDelYes')).trim(), 'Delete notebook');
  await p.click('#lDelYes');
  assert.equal(await text(p, '#status'), 'Notebook deleted.');
  await p.locator('#status:empty').waitFor({ state: 'attached', timeout: 7000 });
  await close(p);
});

test('NOTE-05 in Arabic, deleting a list says so and the message goes away', async () => {
  const p = await person('Rami Aziz', { lang: 'ar' });
  await openNew(p); await p.click('#newListBtn'); await p.fill('#lName', 'سفر'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'سفر' }).waitFor();
  await p.click('#editListBtn'); await p.click('#lDel'); await p.click('#lDelYes');
  assert.equal(await text(p, '#status'), 'تم حذف القائمة.');
  await p.locator('#status:empty').waitFor({ state: 'attached', timeout: 7000 });
  await close(p);
});

test('NOTE-11 a long note grows with its text: the line being typed stays above the formatting bar, and the buttons come after the text', async () => {
  const p = await person('Dina Farouk');
  await newNotebook(p, 'Meetings');
  await p.click('#newNoteBtn'); await p.fill('#nTitle', 'Long note'); await p.click('#nBody');
  for (let i = 1; i <= 40; i++){ if (i > 1) await p.keyboard.press('Enter'); await p.keyboard.type('Line ' + i); }
  const places = () => p.evaluate(() => {
    const at = s => document.querySelector(s).getBoundingClientRect(), r = document.createRange();
    r.selectNodeContents(document.querySelector('#nBody').lastChild);
    return { line: r.getBoundingClientRect().bottom, bar: at('.rt-bar').top, photos: at('#nPhotos').top, del: at('#nDel').top };
  });
  const typing = await places();
  assert.ok(typing.line <= typing.bar, `the last line (${typing.line}) is above the bar (${typing.bar}) while typing`);
  await p.evaluate(() => { const b = document.querySelector('#noteSheet .box'); b.scrollTop = b.scrollHeight; });
  const end = await places();
  assert.ok(end.line <= end.bar && end.bar < end.photos && end.photos < end.del, 'at the end of the note: text, bar, photos, delete: ' + JSON.stringify(end));
  await close(p);
});

test('NOTE-12 on a tablet with the keyboard up, the whole note card fits in what can be seen and the dimmed background covers the rest', async () => {
  const p = await person('Lina Haddad');
  await p.setViewportSize({ width: 1145, height: 516 });
  await newNotebook(p, 'Meetings');
  await p.click('#newNoteBtn'); await p.fill('#nTitle', 'Long note');
  await p.fill('#nBody', Array.from({ length: 30 }, (_, i) => 'Line ' + (i + 1)).join('\n'));
  // no test browser has a tablet's keyboard, so play what the browser reports when it is up
  await p.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { get: () => 281, configurable: true });
    Object.defineProperty(visualViewport, 'offsetTop', { get: () => 44, configurable: true });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  const at = await p.evaluate(() => {
    const r = s => { const { top, bottom } = document.querySelector(s).getBoundingClientRect(); return { top, bottom }; };
    return { dim: r('#noteSheet'), card: r('#noteSheet .box'), back: r('#nBack'), bar: r('.rt-bar') };
  });
  assert.deepEqual(at.dim, { top: 0, bottom: 516 }, 'the dimmed background covers the window');
  assert.ok(at.card.top >= 44 && at.card.bottom <= 44 + 281, 'the card is in the part that can be seen: ' + JSON.stringify(at));
  assert.ok(at.bar.top >= at.card.top && at.bar.bottom <= at.card.bottom + 1, 'the formatting bar is in the card: ' + JSON.stringify(at));
  await p.evaluate(() => { document.querySelector('#noteSheet .box').scrollTop = 0; });
  assert.ok(await p.evaluate(() => document.querySelector('#nBack').getBoundingClientRect().top) >= 44, 'the way back to the notes can be reached');
  await close(p);
});

test('SHARE-01 share a notebook; the other person edits a note and it arrives live', async () => {
  const sara = await person('Sara Ali'), omar = await person('Omar Haddad');
  await newNotebook(sara, 'Trip ideas');
  await writeNote(sara, 'Packing list', 'Passports');
  await share(sara, omar.email, { role: 'edit' });
  await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await openShared(omar, 'Sara Ali', 'Trip ideas');
  await omar.locator('.note-card', { hasText: 'Packing list' }).click();
  await omar.locator('#nBody').click(); await omar.keyboard.press('Control+End'); await omar.keyboard.type('\nCamera');
  await omar.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 });
  await sara.locator('.note-card', { hasText: 'Camera' }).waitFor({ timeout: 10000 });
  assert.match(await sara.locator('.note-card', { hasText: 'Camera' }).innerText(), /Omar Haddad/);
  await close(sara, omar);
});

test('SHARE-MAIL-01 "Email them" in Sharing sends the email from the app itself and never opens your mail app', async () => {
  const owner = await person('Lina', { list: 'Camp food' });
  const guest = email('guest');
  await share(owner, guest);
  const b = owner.locator('#shareSheet .share-mail').first();
  assert.equal(await b.evaluate(x => x.tagName), 'BUTTON');
  assert.equal(await owner.locator('a[href^="mailto:"]').count(), 0);
  await b.click();
  await owner.locator('#shareSheet .share-alert', { hasText: 'Email sent to ' + guest }).waitFor();
  const m = await mail.to(guest);
  assert.equal(m.from, 'tickwise@incodiya.com');
  assert.match(m.text, /Lina shared these with you on Tickwise/);
  assert.match(m.text, /Camp food — Can edit/);
  assert.match(m.text, /\?invite=guest/);
  await close(owner);
});

test('VER-01 version history shows who changed what, and restore brings an old version back', async () => {
  const sara = await person('Huda Karim'), omar = await person('Ziad Tamer');
  await newNotebook(sara, 'Plans');
  await writeNote(sara, 'Friday', 'Dinner at 8');
  await share(sara, omar.email); await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await openShared(omar, 'Huda Karim', 'Plans');
  await omar.locator('.note-card').click(); await omar.fill('#nBody', 'Dinner at 9');
  await omar.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 }); await omar.click('#nBack');
  await sara.locator('.note-card', { hasText: 'Dinner at 9' }).waitFor({ timeout: 10000 });
  await sara.locator('.note-card').click(); await sara.click('#nHist');
  await sara.locator('.ver-row').nth(1).waitFor();
  assert.match(await sara.locator('.ver-row').first().innerText(), /Version 2[\s\S]*Ziad Tamer/);
  await sara.locator('.ver-row').first().click();
  assert.equal(await sara.locator('.ver-text del').first().innerText(), 'Dinner at 8');
  assert.equal(await sara.locator('.ver-text ins').first().innerText(), 'Dinner at 9');
  await sara.click('#nBack'); await sara.locator('.ver-row').nth(1).click(); await sara.click('#nRestore');
  await sara.locator('#nBody').waitFor();
  assert.equal(await sara.locator('#nBody').innerText(), 'Dinner at 8');
  await sara.click('#nHist');
  await sara.locator('.ver-row', { hasText: /Version 3/ }).waitFor();
  assert.match(await sara.locator('.ver-row').first().innerText(), /restored|Restored/);
  await close(sara, omar);
});

// ---- v119: formatted text in notes (scripts/rich-text.js) ----
const noteHtml = p => p.locator('#nBody').evaluate(e => e.innerHTML.replace(/​/g, ''));
// write a formatted note: a heading, a checklist, bold words, a bulleted list and a red amount
async function writeFormatted(p, title){
  await p.click('#newNoteBtn'); await p.fill('#nTitle', title);
  await p.locator('#nBody').click();
  const k = p.keyboard;
  await k.type('Before we go'); await p.click('#rtText'); await p.click('#rtH3');
  // the row became a heading and the cursor is still at its end, in the note
  const at = await p.evaluate(() => { const s = getSelection(); return document.activeElement.id + ' ' + (s.anchorNode && s.anchorNode.parentElement.tagName) + ' ' + s.anchorOffset; });
  assert.equal(at, 'nBody H3 12', 'after Heading: ' + at + ' ' + await noteHtml(p));
  await k.press('End'); await k.press('Enter');
  await p.click('#rtChecks'); await k.type('Passports'); await k.press('Enter'); await k.type('Camera');
  await k.press('Enter'); await p.click('#rtChecks');
  await k.type('Book '); await p.click('#rtBold'); await k.type('the hotel'); await p.click('#rtBold');
  await k.press('Enter'); await p.click('#rtBullets'); await k.type('Out on Friday'); await k.press('Enter'); await k.type('Back on Sunday');
  await k.press('Enter'); await p.click('#rtBullets');
  await k.type('Budget '); await p.click('#rtColour'); await p.click('#rtC-red'); await k.type('1200');
  await p.locator('#nState', { hasText: /Saved|تم الحفظ/ }).waitFor({ timeout: 10000 });
}

test('RICH-01 a note can have a heading, bold words, bullets, a checklist and colours, and keeps them after a reload', async () => {
  const p = await person('Lina Faris');
  await newNotebook(p, 'Trips');
  await writeFormatted(p, 'Trip plan');
  let h = await noteHtml(p);
  assert.match(h, /<h3>Before we go<\/h3>/);
  assert.match(h, /<ul class="checks"><li>Passports<\/li><li>Camera<\/li><\/ul>/);
  assert.match(h, /<b>the hotel<\/b>/);
  assert.match(h, /<ul><li>Out on Friday<\/li><li>Back on Sunday<\/li><\/ul>/);
  assert.match(h, /<span class="c-red">1200<\/span>/);
  // the buttons show the look of the text at the cursor
  await p.locator('#nBody li', { hasText: 'Out on Friday' }).click();
  await p.locator('#rtBullets[aria-pressed="true"]').waitFor();
  assert.equal(await p.locator('#rtChecks').getAttribute('aria-pressed'), 'false');
  await p.locator('#rtIndent').waitFor();          // moving rows in and out shows only in a list
  await p.locator('#nBody h3').click();
  await p.locator('#rtIndent').waitFor({ state: 'hidden' });
  // ticking a row: tap its box; the cursor stays where it was
  await p.locator('#nBody h3').click(); await p.keyboard.press('End');
  const li = p.locator('#nBody ul.checks > li', { hasText: 'Passports' }), box = await li.boundingBox();
  await p.mouse.click(box.x - 14, box.y + box.height / 2);
  assert.equal(await li.getAttribute('data-checked'), '1');
  assert.equal(await p.evaluate(() => getSelection().anchorNode.parentElement.closest('h3') ? 'h3' : 'moved'), 'h3');
  await p.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 });
  // size and highlight on a selected word
  await p.locator('#nBody b').dblclick();
  await p.click('#rtText'); await p.click('#rtSize-l');
  await p.click('#rtColour'); await p.click('#rtH-yellow');
  await p.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 });
  assert.match(await noteHtml(p), /<span class="(h-yellow fs-l|fs-l h-yellow)">/);
  // the note card shows the words, without formatting
  await p.click('#nBack');
  const card = await p.locator('.note-card', { hasText: 'Trip plan' }).innerText();
  assert.match(card, /Before we go ☑ Passports ☐ Camera Book the hotel • Out on Friday • Back on Sunday Budget 1200/);
  // after a reload everything is still there
  await p.reload(); await switchList(p, 'Trips');
  await p.locator('.note-card', { hasText: 'Trip plan' }).click();
  h = await noteHtml(p);
  assert.match(h, /<h3>Before we go<\/h3>/); assert.match(h, /<li data-checked="1">Passports<\/li>/);
  assert.match(h, /<span class="c-red">1200<\/span>/); assert.match(h, /fs-l/);
  const red = await p.locator('#nBody .c-red').evaluate(e => getComputedStyle(e).color);
  assert.notEqual(red, await p.locator('#nBody').evaluate(e => getComputedStyle(e).color), 'red text looks red');
  await close(p);
});

test('RICH-02 History shows formatted text, says when only the formatting changed, and restore brings the old look back', async () => {
  const sara = await person('Rana Hadi'), omar = await person('Tarek Nabil');
  await newNotebook(sara, 'Plans');
  await writeNote(sara, 'Friday', 'Dinner at 8');
  await share(sara, omar.email); await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await openShared(omar, 'Rana Hadi', 'Plans');
  await omar.locator('.note-card').click();
  await omar.locator('#nBody').selectText(); await omar.click('#rtBold');
  await omar.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 }); await omar.click('#nBack');
  // Sara's open note picks up the new look live
  await sara.locator('.note-card').click();
  await sara.locator('#nBody b', { hasText: 'Dinner at 8' }).waitFor({ timeout: 10000 });
  await sara.click('#nHist');
  await sara.locator('.ver-row').nth(1).waitFor();
  await sara.locator('.ver-row').first().click();
  await sara.locator('.ver-text', { hasText: 'Only the formatting changed' }).waitFor();
  await sara.locator('.ver-seg .seg-b').nth(1).click();
  assert.equal(await sara.locator('.ver-body b').innerText(), 'Dinner at 8');
  // version 1 had no bold; restoring it brings that back
  await sara.click('#nBack'); await sara.locator('.ver-row').nth(1).click(); await sara.click('#nRestore');
  await sara.locator('#nBody').waitFor();
  assert.equal(await sara.locator('#nBody b').count(), 0);
  assert.equal(await sara.locator('#nBody').innerText(), 'Dinner at 8');
  await close(sara, omar);
});

test('RICH-03 pasted text keeps bold and lists but never pictures, links or scripts', async () => {
  const p = await person('Nour Sami');
  await newNotebook(p, 'Clips');
  await p.click('#newNoteBtn'); await p.fill('#nTitle', 'Pasted');
  await p.locator('#nBody').click();
  await p.evaluate(() => {
    const d = new DataTransfer();
    d.setData('text/html', '<p>Hello <strong>bold</strong> <a href="javascript:window.__hit=1" onclick="window.__hit=1">link</a><img src=x onerror="window.__hit=1"><script>window.__hit=1</script></p><ul><li style="color:red">One</li></ul><span style="font-weight:700">Heavy</span>');
    d.setData('text/plain', 'Hello bold link One Heavy');
    document.getElementById('nBody').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await p.locator('#nState', { hasText: 'Saved' }).waitFor({ timeout: 10000 });
  const h = await noteHtml(p);
  assert.match(h, /<b>bold<\/b>/); assert.match(h, /<li>One<\/li>/); assert.match(h, /<b>Heavy<\/b>/);
  assert.doesNotMatch(h, /<a|<img|<script|onclick|onerror|style=/);
  assert.equal(await p.evaluate(() => window.__hit), undefined);
  await close(p);
});

test('RICH-04 Arabic: the bar is in Arabic, checklist boxes sit on the right, a reader sees the look but no bar, and an older plain note still reads line by line', async () => {
  const a = await person('Huda Salem', { lang: 'ar' }), b = await person('Karim Fawzi', { lang: 'ar' });
  await newNotebook(a, 'رحلة');
  await a.click('#newNoteBtn'); await a.fill('#nTitle', 'الخطة');
  await a.locator('#nBody').click();
  assert.equal(await a.locator('#rtBold').getAttribute('aria-label'), 'عريض');
  await a.click('#rtChecks'); await a.keyboard.type('جوازات السفر'); await a.keyboard.press('Enter'); await a.keyboard.type('الكاميرا');
  await a.locator('#nState', { hasText: 'تم الحفظ' }).waitFor({ timeout: 10000 });
  const li = a.locator('#nBody ul.checks > li').first(), box = await li.boundingBox();
  assert.equal(await li.evaluate(e => getComputedStyle(e).direction), 'rtl');
  await a.mouse.click(box.x + box.width + 14, box.y + box.height / 2);
  assert.equal(await li.getAttribute('data-checked'), '1');
  await a.locator('#nState', { hasText: 'تم الحفظ' }).waitFor({ timeout: 10000 });
  // a note saved as plain text (as an app from before formatting does) shows line by line
  await a.click('#nBack');
  const id = await a.locator('.note-card').first().getAttribute('data-note');
  const r = await a.evaluate(async id => {
    const path = Object.keys(localStorage).join('\n').match(new RegExp('ulists/([^/]+)/(?:lists/([^/]+)/)?notes'));
    const res = await fetch('/api/act/note.save', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('sl.token') },
      body: JSON.stringify({ owner: path[1], list: path[2] || 'main', id, body: 'سطر أول\nسطر ثانٍ' }) });
    return res.status + ' ' + path[0];
  }, id);
  assert.match(r, /^200 /);
  await a.reload(); await switchList(a, 'رحلة');
  await a.locator('.note-card').first().click();
  assert.equal(await a.locator('#nBody').innerText(), 'سطر أول\nسطر ثانٍ');
  await a.click('#nBack');
  // a reader: the look, no bar, can't type
  await share(a, b.email, { role: 'view' }); await closeShare(a);
  await b.reload(); await b.locator('#main').waitFor();
  await openShared(b, 'Huda Salem', 'رحلة');
  await b.locator('.note-card').first().click();
  await b.locator('#nBody').waitFor();
  assert.equal(await b.locator('.rt-bar').count(), 0);
  assert.equal(await b.locator('#nBody').getAttribute('contenteditable'), null);
  await close(a, b);
});

test('VER-02 the notebook History tab lists created and edited notes', async () => {
  const p = await person('Kamal Issa');
  await newNotebook(p, 'Minutes'); await writeNote(p, 'Monday', 'Item one');
  await p.click('#mHist');
  await p.locator('#main .act-row', { hasText: /Created “Monday”/ }).waitFor();
  await close(p);
});

test('SHARE-02 the share box ticks the open list, and lists and notebooks are grouped', async () => {
  const p = await person('Reem Jaber', { list: 'Groceries' });
  await newNotebook(p, 'Garden');
  await openShareNew(p);
  assert.match(await text(p, '#sharePick'), /Lists[\s\S]*Groceries[\s\S]*Notebooks[\s\S]*Garden/);
  assert.match(await p.locator('#sharePick .pick', { hasText: 'Garden' }).getAttribute('class'), /\bon\b/);
  await close(p);
});

test('SHARE-03 view-only access says whose it is, shows a banner and hides the add bar', async () => {
  const sara = await person('Maha Yousef', { list: 'Groceries' }), omar = await person('Bilal Saad');
  await addItems(sara, ['milk']);
  await share(sara, omar.email, { role: 'view' }); await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await omar.locator('.person[data-uid]', { hasText: 'Maha Yousef' }).click();
  // their home page says whose it is and marks it view only; opening it shows the banner
  await omar.locator('#ownerStrip', { hasText: 'Shared with you by Maha Yousef' }).waitFor();
  // their lists may still be loading for a moment: then their home page
  await omar.locator('#main .home-title', { hasText: "Maha Yousef's pocket" }).waitFor();
  await omar.locator('.home-row', { hasText: 'Groceries' }).locator('.tag', { hasText: 'View only' }).waitFor();
  await switchList(omar, 'Groceries');
  await omar.locator('#ownerStrip .tag', { hasText: 'View only' }).waitFor();
  await omar.locator('#main .viewonly').waitFor();
  assert.equal(await omar.locator('#main .item .check').first().isDisabled(), true);
  await close(sara, omar);
});

test('SHARE-04 an invite for someone without an account turns into access when they sign up', async () => {
  const sara = await person('Noor Hamdan');
  await newNotebook(sara, 'Holiday');
  const mail = email('later');
  await share(sara, mail);
  await sara.locator('#shareSheet .member', { hasText: mail }).waitFor();
  await closeShare(sara);
  const later = await phone(browser); await later.goto(BASE + '/'); await register(later, 'Later Person', mail);
  await later.locator('.person[data-uid]', { hasText: 'Noor Hamdan' }).waitFor({ timeout: 10000 });
  await openShared(later, 'Noor Hamdan', 'Holiday');
  await later.locator('#newNoteBtn').waitFor();
  await close(sara, later);
});

test('PEOPLE-01 the top bar and the people toggle: Me plus the 2 people opened last, "+N" opens everyone with a search box', async () => {
  const me = await person('Hiba Karam', { list: 'Groceries' });
  // the slim top bar: the name Tickwise, then bell, help and my initials together
  assert.match(await text(me, '.toolbar.topbar .tb-brand'), /Tickwise/);
  assert.equal(await me.locator('.tb-acts #bellBtn, .tb-acts #helpBtn, .tb-acts #userBtn').count(), 3);
  assert.equal(await me.locator('#switcher').isVisible(), false);   // nobody shares with me yet
  const names = ['Adel Fakhoury', 'Basma Odeh', 'Fadi Habib', 'Jana Rizk'];
  for (const [i, nm] of names.entries()){
    const o = await person(nm, { list: 'Shop ' + i });
    await share(o, me.email, { role: 'edit' }); await close(o);
  }
  await me.reload(); await me.locator('#switcher .person[data-uid]').nth(2).waitFor();
  // Me + 2 people (first names) + "+2"
  assert.equal(await me.locator('#switcher .person[data-uid]').count(), 3);
  assert.equal((await text(me, '#pocketMore')).trim(), '+2');
  assert.equal(await me.locator('#switcher .person.on').getAttribute('aria-pressed'), 'true');
  // "+2" opens everyone: me first under Recent, then everyone A to Z; the search box narrows it down
  await me.click('#pocketMore');
  await me.locator('#pocketPicker .lp-row').first().waitFor();
  assert.equal(await me.locator('#pocketPicker .lp-row').count(), 5);
  await me.fill('#pocketSearch', 'jana');
  assert.equal(await me.locator('#pocketPicker .lp-row').count(), 1);
  await me.locator('#pocketPicker .lp-row', { hasText: 'Jana Rizk' }).click();
  await me.locator('#ownerStrip', { hasText: 'Jana Rizk' }).waitFor();
  // the open pocket always shows in the toggle, and is the one lit up
  assert.match(await text(me, '#switcher .person.on'), /Jana/);
  assert.equal(await me.locator('#switcher .person[data-uid]').count(), 3);
  await close(me);
});

test('SHARE-05 per-person None / View / Edit changes and Remove take effect', async () => {
  const sara = await person('Lina Bakr', { list: 'Groceries' }), omar = await person('Tariq Wael');
  await share(sara, omar.email);
  const m = sara.locator('#shareSheet .member', { hasText: 'Tariq Wael' });
  if (!(await m.getAttribute('class')).includes('open')) await m.locator('.top').click();
  await m.locator('.acc-row').first().locator('.seg-b[data-role="none"]').click();
  await sara.locator('#shareSheet .share-alert', { hasText: /can no longer open/ }).waitFor();
  await m.locator('.acts .btn-danger').click();
  await sara.locator('#shareSheet .confirm .btn-danger-solid').click();
  await sara.locator('#shareSheet .member', { hasText: 'Tariq Wael' }).waitFor({ state: 'detached' });
  await close(sara, omar);
});

test('SHARE-06 Sharing has People and My things tabs: each thing shows who can open it, and someone can be added from there', async () => {
  const sara = await person('Dana Fares', { list: 'Groceries' }), omar = await person('Karim Saad');
  await newNotebook(sara, 'Garden');
  await share(sara, omar.email);                     // the open notebook is ticked already
  await closeShare(sara);
  await sara.click('#shareBtn');
  assert.match(await sara.locator('#shareSheet .st-tab.on').innerText(), /People/);
  await sara.locator('#shareSheet .member', { hasText: 'Karim Saad' }).waitFor();
  await sara.click('#shareSheet .st-tab[data-tab="things"]');
  const groups = await text(sara, '#shareSheet');
  assert.match(groups, /Shared · 1[\s\S]*Garden[\s\S]*Only you · 1[\s\S]*Groceries/);
  assert.equal(await sara.locator('#shareSheet .thing-row', { hasText: 'Groceries' }).locator('.only-you').count(), 1);
  // open Groceries: nobody can open it yet; add Karim from the chip
  await sara.click('#shareSheet .thing-row:has-text("Groceries")');
  await sara.locator('#shareThing').waitFor();
  await sara.click('#shareThing .add-who:has-text("Karim Saad")');
  await sara.locator('#shareThing .acc-person', { hasText: 'Karim Saad' }).waitFor();
  // back on the tabs, both are shared now
  await sara.click('#shareSubBack');
  await sara.locator('#shareSheet .acc-h', { hasText: 'Shared · 2' }).waitFor();
  await closeShare(sara);
  await close(sara, omar);
});

test('SHARE-07 with nothing to share, Share with someone says so and offers to make something, instead of adding a person who can open nothing', async () => {
  const p = await person('Salma Nader');
  await p.click('#shareBtn'); await p.click('#shareNewBtn');
  await p.locator('#shareNothing').waitFor();
  assert.match(await text(p, '#shareNothing'), /Nothing to share yet[\s\S]*First make a list/);
  assert.equal(await p.locator('#shareEmail, #shareAddBtn').count(), 0);
  // the button closes Sharing and opens the + New menu; the new list can then be shared
  await p.click('#shareCreateFirst');
  assert.equal(await p.locator('#shareSheet').count(), 0);
  await p.click('#newListBtn'); await p.fill('#lName', 'Groceries'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'Groceries' }).waitFor();
  await openShareNew(p);
  assert.match(await p.locator('#sharePick .pick', { hasText: 'Groceries' }).getAttribute('class'), /\bon\b/);
  await p.locator('#shareAddBtn').waitFor();
  await close(p);
});

test('SHARE-08 with nothing to share while looking at someone else’s lists, the button goes to my own pocket first', async () => {
  const owner = await person('Hala Zein', { list: 'Party' }), p = await person('Ziad Amin');
  await share(owner, p.email); await closeShare(owner);
  await p.locator('.person[data-uid]', { hasText: 'Hala' }).click();
  await p.locator('#ownerStrip', { hasText: 'Hala Zein' }).waitFor();
  await p.click('#shareBtn'); await p.click('#shareNewBtn');
  await p.locator('#shareNothing').waitFor();
  assert.equal(await p.locator('#shareEmail').count(), 0);
  await p.click('#shareCreateFirst');
  await p.locator('#newSheet').waitFor();
  await p.click('#newListBtn'); await p.fill('#lName', 'Mine'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'Mine' }).waitFor();
  await close(owner, p);
});

test('TOP-01 the top bar stays at the top of the screen while a long list scrolls, with the list title just under it', async () => {
  const p = await person('Rami Saleh', { list: 'Big shop' });
  await addItems(p, ['apples','bananas','carrots','dates','eggs','flour','grapes','honey','ice','jam','kale','lemons','mango','nuts','oats','pears','quinoa','rice','salt','tea','udon','vinegar','water','yogurt']);
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(300);
  const r = await p.evaluate(() => {
    const bar = document.querySelector('.toolbar.topbar').getBoundingClientRect();
    const hdr = document.querySelector('header').getBoundingClientRect();
    const ub = document.querySelector('#userBtn').getBoundingClientRect();
    return { y: scrollY, barTop: bar.top, barBottom: bar.bottom, hdrTop: hdr.top, ubTop: ub.top };
  });
  assert.ok(r.y > 200, JSON.stringify(r));                              // the page really scrolled
  assert.ok(r.barTop >= -1 && r.barTop < 2 && r.ubTop > 0, JSON.stringify(r)); // bar pinned and visible
  assert.ok(Math.abs(r.hdrTop - r.barBottom) < 2, JSON.stringify(r));   // title sits right under it
  await close(p);
});

test('RAIL-01 a long list: the title shrinks to one line, a coloured section rail follows the scroll and jumps on tap', async () => {
  const p = await person('Hala Nasser', { list: 'Week shop' });
  await addItems(p, ['apples','bananas','2 milk','cheese','yogurt','chicken','bread','rice','olive oil','tea','sugar','water','dish soap','tissues','toothpaste']);
  await p.evaluate(() => document.activeElement.blur());
  // two or more sections: the rail is there, one button per section, each with its own colour and count
  const rail = await p.evaluate(() => [...document.querySelectorAll('#main .cat-rail .rail-btn')].map(b => ({ n: b.querySelector('.rail-n').textContent, c: b.style.getPropertyValue('--c'), on: b.classList.contains('on') })));
  assert.ok(rail.length >= 5, JSON.stringify(rail));
  assert.equal(new Set(rail.map(r => r.c)).size, rail.length);           // every section has its own colour
  assert.ok(rail[0].on, 'the first section is lit at the top');
  assert.equal(await p.locator('body.slim').count(), 0);
  // scroll: the title becomes one slim line with the count, the List/Shop/History tabs step aside
  await p.mouse.wheel(0, 700); await sleep(500);
  assert.equal(await p.locator('body.slim').count(), 1);
  assert.match(await text(p, '#titleCount'), /15 to get/);
  assert.equal(await p.locator('header .mode').isVisible(), false);
  // tapping a section's button brings its heading just under the title and lights its button
  const tap = async k => {
    await p.locator('#main .cat-rail .rail-btn').nth(k).click(); await sleep(900);
    return p.evaluate(k => {
      const g = [...document.querySelectorAll('#main .rail-body .group[data-cat]')][k];
      const bs = [...document.querySelectorAll('#main .cat-rail .rail-btn')];
      return { gh: g.querySelector('.gh').getBoundingClientRect().top, hdr: document.querySelector('header').getBoundingClientRect().bottom,
        lit: bs.findIndex(b => b.classList.contains('on')), atEnd: innerHeight + scrollY >= document.documentElement.scrollHeight - 4 };
    }, k);
  };
  let r = await tap(2);
  assert.equal(r.lit, 2, JSON.stringify(r));
  assert.ok(Math.abs(r.gh - r.hdr) < 12, JSON.stringify(r));
  // the last section can't reach the top at the end of the page, but its button still lights
  r = await tap(rail.length - 1);
  assert.equal(r.lit, rail.length - 1, JSON.stringify(r));
  assert.ok(r.atEnd || Math.abs(r.gh - r.hdr) < 12, JSON.stringify(r));
  // tapping the slim title goes back to the top, where the tabs are again
  await p.click('#title'); await sleep(900);
  assert.equal(await p.locator('body.slim').count(), 0);
  assert.equal(await p.locator('header .mode').isVisible(), true);
  // a list with one section still has the rail
  await newList(p, 'Odd jobs');
  await addItems(p, ['tissues']);
  assert.equal(await p.locator('#main .cat-rail .rail-btn').count(), 1);
  await switchList(p, 'Week shop');
  // searching shows plain results, without the rail
  await p.fill('#itemSearch', 'tea'); await sleep(300);
  assert.equal(await p.locator('#main .cat-rail').count(), 0);
  await close(p);
});

test('BACK-01 a long list scrolled down: the slim title has a back button to My pocket, as the list bar has gone up out of sight', async () => {
  const p = await person('Back Tester', { list: 'Long shop' });
  await addItems(p, ['apples','bananas','cheese','yogurt','chicken','bread','rice','olive oil','tea','sugar','water','dish soap','tissues','toothpaste','pasta']);
  await p.evaluate(() => document.activeElement.blur());
  assert.equal(await p.locator('#pageBack').isVisible(), false);   // at the top the list bar's own back button is there
  await p.mouse.move(200, 400); await p.mouse.wheel(0, 900); await sleep(500);
  assert.equal(await p.locator('body.slim').count(), 1);
  assert.ok(await p.locator('#homeBtn').evaluate(e => e.getBoundingClientRect().bottom <= 0), 'the list bar is scrolled away');
  assert.equal(await p.locator('#pageBack').isVisible(), true);
  await p.click('#pageBack');
  await p.locator('body.home').waitFor();
  assert.equal(await p.locator('#pageBack').isVisible(), false);
  await close(p);
});

test('FLICK-01 scrolling down a short list on an iPhone: the title shrinks once and the page keeps going down, no jumping back to the top', async () => {
  // iPhone 15 shape, with the notch and home-bar spaces that headless Chromium leaves at 0
  const p = await phone(browser, { viewport: { width: 393, height: 852 } });
  const notch = async r => { const res = await r.fetch(); const body = (await res.text()).replaceAll('env(safe-area-inset-top)', '59px').replaceAll('env(safe-area-inset-bottom)', '34px'); await r.fulfill({ response: res, body }); };
  await p.route(/styles\.css/, notch); await p.route(/\/(index\.html)?(\?.*)?$/, notch);
  await p.goto(BASE + '/');
  await register(p, 'Rana Saad', email('rana'));
  await newList(p, '6 December', 'todo');
  await addItems(p, ['Add the creation date for the item', 'Call Liva for car', 'Call neighbor', 'Call Rajhi for hasm visa', 'Pay electricity bill', 'Check server payment']);
  await p.evaluate(() => document.activeElement.blur()); await sleep(300);
  await p.evaluate(() => { window.__slim = []; new MutationObserver(() => window.__slim.push(document.body.classList.contains('slim'))).observe(document.body, { attributes: true, attributeFilter: ['class'] }); });
  const at = () => p.evaluate(() => ({ y: scrollY, top: document.querySelector('#main .item').getBoundingClientRect().top }));
  let last = await at();
  for (let i = 0; i < 20; i++){
    await p.mouse.wheel(0, 15); await sleep(80);
    const now = await at();
    assert.ok(now.y >= last.y, `the page jumped back up: ${JSON.stringify(last)} -> ${JSON.stringify(now)}`);
    assert.ok(now.top <= last.top, `the items jumped down: ${JSON.stringify(last)} -> ${JSON.stringify(now)}`);
    last = now;
  }
  assert.deepEqual(await p.evaluate(() => window.__slim), [true], 'the title shrank once and stayed slim');
  // back at the top the full title and the List/Do/History tabs return
  for (let i = 0; i < 25; i++){ await p.mouse.wheel(0, -15); await sleep(40); }
  await sleep(300);
  assert.equal(await p.locator('body.slim').count(), 0);
  assert.equal(await p.locator('header .mode').isVisible(), true);
  await close(p);
});

test('FLICK-02 a short page can be scrolled to its end: the page is never shorter for a moment while the title shrinks (Safari then jumps back up)', async () => {
  const p = await person('Nader Omar');
  await newCollect(p, 'Swimming coach gift collection for all the boys in the club', { goal: '2500', currency: 'SAR' });
  for (const [n, a] of [['Omar', '300'], ['Talal', '400'], ['Fouad', '200'], ['Emad', '350']]) await addPayer(p, n, a);
  await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await sleep(300);
  // Chromium doesn't jump like Safari, so look at the page's length each time the app measures the title
  const full = await p.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'), page = document.documentElement;
    window.__len = [];
    Object.defineProperty(document.querySelector('header'), 'offsetHeight', { get(){ window.__len.push(page.scrollHeight); return d.get.call(this); } });
    return page.scrollHeight;
  });
  await p.mouse.move(200, 400);
  for (let i = 0; i < 30; i++){ await p.mouse.wheel(0, 20); await sleep(40); }
  assert.equal(await p.locator('body.slim').count(), 1);
  const shortest = await p.evaluate(() => Math.min(...window.__len));
  assert.ok(shortest >= full, `the page was ${full - shortest}px shorter for a moment`);
  // at the end, the last person is above the + Add person button
  const [last, add] = await p.evaluate(() => [[...document.querySelectorAll('#main .col-row')].pop().getBoundingClientRect().bottom, document.getElementById('addPayerBtn').getBoundingClientRect().top]);
  assert.ok(last <= add, `the last person ends at ${last}, under the button at ${add}`);
  await close(p);
});

// Chromium has no on-screen keyboard, so this plays an iPhone's: the screen stays 844 high with fixed bars at its bottom,
// 300 of it is under the keyboard, and innerHeight counts only what still has page in it (so it's short at the end of a page)
test('FLICK-03 iPhone keyboard up, scrolling back up from the end of the page: the tabs stay away, the add bar stays on the keyboard, and the page keeps its length', async () => {
  const p = await person('Salem Adel');
  await newWeight(p, 'My weight', { start: '101.1', goal: '87' });
  for (const w of ['101', '100', '99.2']) await weighIn(p, w);
  const full = await p.evaluate(() => { document.activeElement.blur(); return document.documentElement.scrollHeight; });
  await p.evaluate(() => {
    const vv = window.visualViewport; window.__kb = { covered: 0, top: 0, inner: 844 };
    Object.defineProperty(vv, 'height', { get: () => 844 - window.__kb.covered });
    Object.defineProperty(vv, 'offsetTop', { get: () => window.__kb.top });
    Object.defineProperty(window, 'innerHeight', { get: () => window.__kb.inner });
    window.__at = async (covered, top, scroll) => {
      window.__kb = { covered, top, inner: 844 - top };   // top 300 = the end of the page, just above the keyboard
      vv.dispatchEvent(new Event(scroll ? 'scroll' : 'resize')); if (scroll) window.dispatchEvent(new Event('scroll'));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const bar = document.getElementById('addbar');
      return { typing: document.body.classList.contains('typing'), tabs: document.getElementById('tabBar').offsetHeight, gap: Math.round(bar.getBoundingClientRect().bottom - (top + 844 - covered)),
        faded: getComputedStyle(bar).opacity === '0', page: document.documentElement.scrollHeight };
    };
  });
  await p.focus('#addInput');
  const seen = [await p.evaluate(() => window.__at(300, 300, false))];
  for (let top = 270; top >= 0; top -= 30) seen.push(await p.evaluate(t => window.__at(300, t, true), top));
  seen.push(await p.evaluate(() => window.__at(300, 0, false)));
  for (const s of seen){ assert.ok(s.typing && !s.tabs, `the tabs came back: ${JSON.stringify(s)}`); assert.equal(s.gap, 0, 'the add bar is right on the keyboard'); assert.equal(s.page, full, 'the page keeps its length'); }
  // while it has to catch up with the moving page the bar is out of sight; it's back once the page is still, still in use
  assert.ok(seen.slice(1, -1).every(s => s.faded));
  await p.waitForFunction(() => getComputedStyle(document.getElementById('addbar')).opacity === '1');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'addInput');
  // the keyboard closes: the tabs are back under the add bar
  await p.evaluate(() => document.activeElement.blur()); await p.evaluate(() => window.__at(0, 0, false));
  assert.equal(await p.locator('body.typing').count(), 0); assert.equal(await p.locator('#tabBar').isVisible(), true);
  await close(p);
});

test('HOME-01 the home page (My pocket) lists every list, notebook and budget with filter chips and search inside; a tap opens one, ‹ comes back, ⋯ manages it', async () => {
  const p = await person('Lama Fahad', { list: 'Groceries' });
  await newList(p, 'Weekend jobs', 'todo');
  await newNotebook(p, 'Recipes');
  await newBudget(p, 'December');
  // ‹ goes to the home page: grouped, with + New, and no list bar or list title
  await p.click('#homeBtn');
  await p.locator('body.home').waitFor();
  assert.match(await text(p, '#main'), /My pocket[\s\S]*Lists\s*2[\s\S]*Groceries[\s\S]*Weekend jobs[\s\S]*Notebooks\s*1[\s\S]*Recipes[\s\S]*Budgets\s*1[\s\S]*December/i);
  // filter chips narrow it to one kind
  await p.click('.home-filter .chip[data-filter="notes"]');
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Recipes']);
  await p.click('.home-filter .chip[data-filter="all"]');
  assert.equal(await p.locator('.home-row').count(), 4);
  assert.equal(await p.locator('header').isVisible(), false);
  assert.equal(await p.locator('#listbar').isVisible(), false);
  assert.equal(await p.locator('#homeNewBtn').isVisible(), true);
  // the search box narrows it down
  await p.fill('#homeSearch', 'week');
  assert.equal(await p.locator('.home-row').count(), 1);
  await p.fill('#homeSearch', '');
  // …and looks inside: an item name finds the list it is in
  await p.locator('.home-row', { hasText: 'Groceries' }).locator('.home-open').click();
  await addItems(p, ['Saffron']);
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  await p.fill('#homeSearch', 'saffron');
  await p.locator('.home-row', { hasText: /Groceries[\s\S]*1 found: Saffron/ }).waitFor();
  assert.equal(await p.locator('.home-row').count(), 1);
  await p.fill('#homeSearch', '');
  // ✎ opens that list's settings without opening it
  await p.locator('.home-row', { hasText: 'Weekend jobs' }).locator('.home-edit').click();
  await p.locator('#lName').waitFor();
  assert.equal(await p.inputValue('#lName'), 'Weekend jobs');
  await p.keyboard.press('Escape'); await p.locator('#lName').waitFor({ state: 'detached' });
  // a tap opens it, with the switcher showing its kind
  await p.locator('.home-row', { hasText: 'Weekend jobs' }).locator('.home-open').click();
  await p.locator('#listSearchBtn.on', { hasText: 'Weekend jobs' }).waitFor();
  assert.match(await text(p, '#listSearchBtn'), /To-do/);
  assert.equal(await p.locator('body.home').count(), 0);
  // opening the app again starts on the home page
  await p.reload(); await p.locator('body.home').waitFor();
  await close(p);
});

test('DATE-01 creation dates: on each My pocket row, on items, budget entries and note cards, and in full when an item is opened', async () => {
  const p = await person('Dana Khalid', { list: 'Groceries' });
  // items and notes are dated by the server, so the test uses the real day (the page's clock can't move the server's)
  const now = new Date(), day = `${now.getDate()} ${now.toLocaleDateString('en-GB', { month: 'short' })}`;
  const full = `${now.getDate()} ${now.toLocaleDateString('en-GB', { month: 'long' })} ${now.getFullYear()}`;
  const today = new RegExp('Created ' + day);
  assert.match(await text(p, '#listCreated'), today);   // under the list's title
  await addItems(p, ['Milk']);
  assert.match(await item(p, 'Milk').locator('.meta .when').innerText(), new RegExp(day));
  await item(p, 'Milk').locator('.body').click();
  await p.locator('#sheet:not(.hidden)').waitFor();
  assert.match(await text(p, '#eCreated'), new RegExp(`Created ${full} at`));
  await p.click('#eCancel');
  await newNotebook(p, 'Ideas'); await writeNote(p, 'Trip', 'Book the hotel');
  assert.match(await p.locator('.note-card .nc').innerText(), today);
  assert.match(await text(p, '#listCreated'), today);
  await newBudget(p, 'December'); await spend(p, 'Lunch', '40');
  assert.match(await entry(p, 'Lunch').locator('.meta .when').innerText(), new RegExp(day));
  assert.match(await text(p, '#listCreated'), today);
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  for (const name of ['Groceries', 'Ideas', 'December'])
    assert.match(await p.locator('.home-row', { hasText: name }).locator('.home-date').innerText(), today);
  await close(p);
});

test('HOME-03 lists other people share with me show in My pocket under Shared with you, and open in their space', async () => {
  const amira = await person('Amira Saleh', { list: 'Weekly groceries' }), me = await person('Hadi Omar', { list: 'Mine' });
  await newList(amira, 'Eid party', 'event');
  await share(amira, me.email, { role: 'edit', open: ['Weekly groceries', 'Eid party'] }); await closeShare(amira);
  await me.reload(); await me.locator('body.home').waitFor();
  await me.locator('.home-label.k-shared').waitFor();
  assert.deepEqual((await me.locator('.home-row.shared b').allTextContents()).sort(), ['Eid party', 'Weekly groceries']);
  assert.match(await text(me, '.home-row.shared >> nth=0'), /Amira Saleh/);
  await me.click('.home-filter .chip[data-filter="shared"]');
  assert.equal(await me.locator('.home-row').count(), 2);
  await me.locator('.home-row.shared', { hasText: 'Eid party' }).locator('.home-open').click();
  await me.locator('#listSearchBtn.on', { hasText: 'Eid party' }).waitFor();
  await me.locator('#ownerStrip', { hasText: 'Shared with you by Amira Saleh' }).waitFor();
  await close(amira, me);
});

test('HOME-07 lists shared with me show at once from the copy on this phone, and one slow list never holds back the others', async () => {
  const amira = await person('Amira Saleh', { list: 'Weekly groceries' }), me = await person('Hadi Omar', { list: 'Mine' });
  await addItems(amira, ['rice']);
  await newList(amira, 'Eid party', 'event');
  await share(amira, me.email, { role: 'edit', open: ['Weekly groceries', 'Eid party'] }); await closeShare(amira);
  await me.reload(); await me.locator('.home-row.shared').nth(1).waitFor();
  await me.locator('.home-row.shared', { hasText: 'Weekly groceries' }).filter({ hasText: '1 to get' }).waitFor();
  const slow = await me.evaluate(() => Object.keys(localStorage).filter(k => /^sl\.c:[^:]+:ulists\/[^/]+\/lists\/[^/]+$/.test(k))
    .find(k => (JSON.parse(localStorage.getItem(k)).data || {}).name === 'Weekly groceries').split(':')[2]);
  const isSlow = r => decodeURIComponent(r.request().url()).includes(slow);
  let open; const held = new Promise(ok => { open = ok; });

  // nothing answers: what this phone kept is there anyway
  await me.route(/\/api\/docs?\?/, async r => { await held; await r.continue().catch(() => {}); });
  await me.reload();
  await me.locator('.home-row.shared', { hasText: 'Weekly groceries' }).filter({ hasText: '1 to get' }).waitFor({ timeout: 5000 });
  assert.equal(await me.locator('.home-row.shared').count(), 2);
  // the same on her own page, with how much is in each list
  await me.locator('.person[data-uid]', { hasText: 'Amira' }).click();
  await me.locator('.home-row:not(.shared)', { hasText: 'Weekly groceries' }).filter({ hasText: '1 to get' }).waitFor({ timeout: 5000 });
  await me.locator('.person[data-uid]').first().click(); await me.locator('.home-row.shared').nth(1).waitFor();
  // then the server's answer brings what changed meanwhile
  await switchList(amira, 'Weekly groceries'); await addItems(amira, ['tea']); await sleep(500); open();
  await me.locator('.home-row.shared', { hasText: 'Weekly groceries' }).filter({ hasText: '2 to get' }).waitFor({ timeout: 5000 });
  await me.unroute(/\/api\/docs?\?/);

  // nothing kept, and one list's answer is stuck: the other shows without it
  let release; const stuck = new Promise(ok => { release = ok; });
  await me.route(/\/api\/docs?\?/, async r => { if (isSlow(r)) await stuck; await r.continue().catch(() => {}); });
  await me.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sl.c:')) localStorage.removeItem(k); });
  await me.reload();
  await me.locator('.home-row.shared', { hasText: 'Eid party' }).waitFor({ timeout: 5000 });
  assert.equal(await me.locator('.home-row.shared').count(), 1);
  release();
  await me.locator('.home-row.shared', { hasText: 'Weekly groceries' }).waitFor({ timeout: 5000 });
  await close(amira, me);
});

test('HOME-04 the View menu changes how My pocket looks, sorts it, and is remembered', async () => {
  const p = await person('Rana Haddad', { list: 'Zucchini shopping' });
  await addItems(p, ['milk', 'eggs']);
  await newList(p, 'Apple chores', 'todo');
  await newNotebook(p, 'Middle notes');
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  const names = async () => p.locator('.home-row b').allTextContents();
  // today's look is the default: rows grouped by kind
  assert.equal(await p.locator('.home-row.lay-rows').count(), 3);
  assert.equal(await p.locator('.home-label').count(), 2);
  await p.click('#homeViewBtn'); await p.locator('#viewSheet').waitFor();
  assert.equal(await p.locator('#viewSheet .vw-lay').count(), 6);
  await p.click('.vw-lay[data-layout="compact"]');
  assert.equal(await p.locator('.home-row.lay-compact').count(), 3);
  // sort by name, then one list without kind sections
  await p.click('#viewSheet .vw-sorts .chip[data-sort="name"]');
  await p.click('#view_group');
  assert.equal(await p.locator('.home-label').count(), 0);
  assert.deepEqual(await names(), ['Apple chores', 'Middle notes', 'Zucchini shopping']);
  await p.click('#viewDone'); await p.locator('#viewSheet').waitFor({ state: 'detached' });
  // remembered after the app opens again
  await p.reload(); await p.locator('body.home .home-row.lay-compact').first().waitFor();
  assert.deepEqual(await names(), ['Apple chores', 'Middle notes', 'Zucchini shopping']);
  // grid and cards
  await p.click('#homeViewBtn'); await p.click('.vw-lay[data-layout="grid"]');
  assert.equal(await p.locator('.home-grid .home-row.lay-grid').count(), 3);
  await p.click('.vw-lay[data-layout="cards"]');
  // only a list with items has a done ring
  assert.equal(await p.locator('.home-row.lay-cards .home-ring').count(), 1);
  // shelves: one sideways row per kind; See all picks that kind
  await p.click('.vw-lay[data-layout="shelves"]'); await p.click('#viewDone');
  assert.equal(await p.locator('.home-shelf').count(), 2);
  await p.locator('.home-label.k-notes .home-see').click();
  assert.equal(await p.locator('.home-filter .chip.on').getAttribute('data-filter'), 'notes');
  assert.deepEqual(await names(), ['Middle notes']);
  await p.click('.home-filter .chip[data-filter="all"]');
  // recent: the last change first, under Today
  await p.click('#homeViewBtn'); await p.click('.vw-lay[data-layout="recent"]'); await p.click('#viewDone');
  assert.match(await text(p, '.home-day'), /Today/i);
  assert.equal((await names())[0], 'Middle notes');
  // back to the usual view
  await p.click('#homeViewBtn'); await p.click('#viewReset');
  assert.equal(await p.locator('.home-row.lay-rows').count(), 3);
  assert.equal(await p.locator('#viewReset').count(), 0);
  await close(p);
});

test('HOME-05 choosing a kind in My pocket shows a + beside its name that makes one of that kind, in every layout; All, Shared with you and Archived have none', async () => {
  const p = await person('Huda Nasser', { list: 'Groceries' });
  await newNotebook(p, 'Recipes');
  await newBudget(p, 'December');
  const home = async () => { await p.click('#homeBtn'); await p.locator('body.home').waitFor(); };
  const pick = k => p.click(`.home-filter .chip[data-filter="${k}"]`);
  await home();
  assert.equal(await p.locator('#homeKindAdd').count(), 0);   // All
  // the chosen tile has one colour, whatever its kind (v174)
  const chosen = {};
  for (const k of ['all', 'list', 'notes', 'budget']){
    await pick(k);
    chosen[k] = await p.locator('.home-filter .chip.on').evaluate(e => { e.style.transition = 'none'; return getComputedStyle(e).backgroundColor; });
  }
  assert.equal(new Set(Object.values(chosen)).size, 1, JSON.stringify(chosen));
  // its + is small and has that colour too, with room around it for a finger
  const add = await p.locator('#homeKindAdd').evaluate(e => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, hit = y => document.elementFromPoint(x, y) === e;
    return { w: r.width, bg: getComputedStyle(e).backgroundColor, above: hit(r.top - 6), below: hit(r.bottom + 6) };
  });
  assert.deepEqual(add, { w: 30, bg: chosen.budget, above: true, below: true });
  await pick('all');
  // each kind's + opens the form of that kind, with no question first
  for (const [kind, name, title] of [['list', 'New list', /New list/], ['notes', 'New notebook', /New notebook/], ['budget', 'New budget', /New budget/]]){
    await pick(kind);
    assert.equal(await p.getAttribute('#homeKindAdd', 'aria-label'), name);
    assert.equal(await p.locator('.home-label').count(), 1);
    await p.click('#homeKindAdd');
    assert.match(await text(p, '#listSheet h3'), title);
    assert.equal(await p.locator('#newSheet').count(), 0);
    await p.keyboard.press('Escape'); await p.locator('#listSheet').waitFor({ state: 'detached' });
  }
  // it really makes one of that kind, and My pocket counts it
  await pick('notes'); await p.click('#homeKindAdd');
  await p.fill('#lName', 'Meetings'); await p.click('#lSave');
  await p.locator('#newNoteBtn').waitFor();
  await home(); await pick('notes');
  assert.deepEqual((await p.locator('.home-row b').allTextContents()).sort(), ['Meetings', 'Recipes']);
  assert.match(await text(p, '.home-label'), /Notebooks\s*2/);
  // still there when a search finds nothing, and in every layout
  await p.fill('#homeSearch', 'zzz');
  assert.equal(await p.locator('.home-row').count(), 0);
  assert.equal(await p.locator('#homeKindAdd').count(), 1);
  await p.fill('#homeSearch', '');
  for (const layout of ['compact', 'grid', 'cards', 'shelves', 'recent', 'rows']){
    await p.click('#homeViewBtn'); await p.click(`.vw-lay[data-layout="${layout}"]`); await p.click('#viewDone');
    await p.locator('#viewSheet').waitFor({ state: 'detached' });
    assert.equal(await p.locator('#homeKindAdd').count(), 1, layout);
    assert.equal(await p.locator('.home-row').count(), 2, layout);
  }
  // Archived and Shared with you are not kinds; someone else's pocket has no +
  await p.locator('.home-row', { hasText: 'Meetings' }).locator('.home-edit').click(); await p.click('#lArchive');
  await pick('archived'); await p.locator('.home-arch-hint').waitFor();
  assert.equal(await p.locator('#homeKindAdd').count(), 0);
  await pick('all');
  const q = await person('Majed Salem', { list: 'Tools' });
  await share(p, q.email, { role: 'edit', open: ['Groceries'] }); await closeShare(p);
  await q.reload(); await q.locator('body.home').waitFor();
  await q.locator('.home-filter .chip[data-filter="shared"]').click();
  assert.equal(await q.locator('#homeKindAdd').count(), 0);
  await close(p, q);
});

test('HOME-08 each kind in My pocket has its own sort, beside its name: it is remembered, leaves the other kinds alone, and the View menu replaces it', async () => {
  const p = await person('Salma Aziz', { list: 'Zebra shopping' });
  await newList(p, 'Apple chores', 'todo'); await addItems(p, ['sweep', 'dust']);
  for (const [name, spent] of [['March', '50'], ['April', '900'], ['May', '200']]){ await newBudget(p, name); await spend(p, 'Food', spent); }
  await newNotebook(p, 'Only one');
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  const pick = k => p.click(`.home-filter .chip[data-filter="${k}"]`);
  const names = () => p.locator('.home-row b').allTextContents();
  const sort = async s => { await p.click('#homeSortBtn'); await p.click(`#sortSheet [data-sort="${s}"]`); await p.locator('#sortSheet').waitFor({ state: 'detached' }); };
  // All has no such button, and neither has a kind with one entry
  assert.equal(await p.locator('#homeSortBtn').count(), 0);
  await pick('notes'); assert.equal(await p.locator('#homeSortBtn').count(), 0);
  await pick('budget');
  assert.match(await text(p, '#homeSortBtn'), /Your order/);
  await p.click('#homeSortBtn');
  assert.match(await text(p, '#sortSheet h3'), /Sort Budgets/);
  assert.deepEqual(await p.locator('#sortSheet .sort-opt').evaluateAll(x => x.map(e => e.dataset.sort)), ['own', 'changed', 'newest', 'oldest', 'name', 'nameZ', 'spent']);
  assert.equal(await p.locator('#sortSheet [aria-checked="true"]').getAttribute('data-sort'), 'own');
  await p.keyboard.press('Escape'); await p.locator('#sortSheet').waitFor({ state: 'detached' });
  for (const [s, want] of [['name', ['April', 'March', 'May']], ['nameZ', ['May', 'March', 'April']], ['newest', ['May', 'April', 'March']], ['oldest', ['March', 'April', 'May']], ['changed', ['May', 'April', 'March']], ['spent', ['April', 'May', 'March']]]){
    await sort(s); assert.deepEqual(await names(), want, s);
  }
  assert.match(await text(p, '#homeSortBtn'), /Most spent/);
  // the lists keep theirs, and offer Most to do instead of Most spent
  await pick('list');
  assert.match(await text(p, '#homeSortBtn'), /Your order/);
  await p.click('#homeSortBtn'); assert.equal(await p.locator('#sortSheet [data-sort="spent"]').count(), 0); await p.click('#sortCancel');
  await sort('todo'); assert.deepEqual(await names(), ['Apple chores', 'Zebra shopping']);
  // All shows each kind in its own order, also after the app opens again
  await p.reload(); await p.locator('body.home .home-row').first().waitFor();
  const all = ['Apple chores', 'Zebra shopping', 'Only one', 'April', 'May', 'March'];
  await p.waitForFunction(w => [...document.querySelectorAll('.home-row b')].map(e => e.textContent).join() === w, all.join());
  await pick('budget');
  // in every layout but Recent, which is always the latest first
  for (const layout of ['compact', 'grid', 'cards', 'shelves', 'recent', 'rows']){
    await p.click('#homeViewBtn'); await p.click(`.vw-lay[data-layout="${layout}"]`); await p.click('#viewDone');
    assert.equal(await p.locator('#homeSortBtn').count(), layout === 'recent' ? 0 : 1, layout);
    assert.deepEqual(await names(), layout === 'recent' ? ['May', 'April', 'March'] : ['April', 'May', 'March'], layout);
  }
  // an order picked in the View menu is for every kind
  await p.click('#homeViewBtn'); await p.click('#viewSheet .chip[data-sort="name"]'); await p.click('#viewDone');
  assert.match(await text(p, '#homeSortBtn'), /Name A–Z/); assert.deepEqual(await names(), ['April', 'March', 'May']);
  await sort('oldest');
  await p.click('#homeViewBtn'); await p.click('#viewReset'); await p.click('#viewDone');
  assert.match(await text(p, '#homeSortBtn'), /Your order/);
  // what others share, and archived ones, can be sorted too
  const q = await person('Tariq Omar', { list: 'Tools' });
  await share(p, q.email, { role: 'edit', open: ['Only one', 'March', 'April'] }); await closeShare(p);
  await q.reload(); await q.locator('body.home').waitFor();
  await q.locator('.home-filter .chip[data-filter="shared"]').click(); await q.locator('.home-row.shared').nth(2).waitFor();
  assert.match(await text(q, '#homeSortBtn'), /Usual order/);
  await q.click('#homeSortBtn'); await q.click('#sortSheet [data-sort="nameZ"]');
  assert.deepEqual(await q.locator('.home-row b').allTextContents(), ['Only one', 'March', 'April']);
  await close(p, q);
});

test('HOME-09 Arabic: the sort button fits beside the + on a small phone', async () => {
  const p = await person('هدى', { lang: 'ar', list: 'مشتريات' });
  await newList(p, 'مهام', 'todo');
  await p.setViewportSize({ width: 320, height: 640 });
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  await p.click('.home-filter .chip[data-filter="list"]');
  await p.click('#homeSortBtn'); assert.match(await text(p, '#sortSheet h3'), /ترتيب القوائم/);
  await p.click('#sortSheet [data-sort="todo"]');
  const box = s => p.locator(s).boundingBox(), add = await box('#homeKindAdd'), so = await box('#homeSortBtn'), n = await box('.home-label .n');
  assert.ok(add.x + add.width <= so.x && so.x + so.width <= n.x, 'the +, the sort button and the count should not overlap');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await close(p);
});

test('HOME-10 what others share is grouped by kind, each with its name and count, in every layout that groups', async () => {
  const p = await person('Amina Farid', { list: 'Groceries' });
  await newBudget(p, 'January spending', { limit: '500' }); await newList(p, 'To do', 'todo'); await newNotebook(p, 'Recipes'); await newBudget(p, 'Egypt budget');
  const q = await person('Karim Adel', { list: 'Mine' }), r = await person('Laila Adel', { list: 'Mine' });
  await share(p, q.email, { role: 'edit', open: ['Groceries', 'January spending', 'To do', 'Recipes', 'Egypt budget'] }); await closeShare(p);
  await switchList(p, 'Groceries');   // the open one is picked from the start
  await share(p, r.email, { role: 'edit', open: ['Groceries', 'To do'] }); await closeShare(p);
  await q.reload(); await q.locator('body.home').waitFor(); await q.locator('.home-row.shared').nth(4).waitFor();
  // each heading with what is under it, top to bottom (by its parts: innerText has no space between them when the page draws itself again just then)
  const sections = pg => pg.locator('#main .home-sublabel, #main .home-row').evaluateAll(es => { const out = []; for (const e of es){ if (e.classList.contains('home-sublabel')) out.push([[...e.querySelectorAll('span')].map(x => x.textContent).join(' ')]); else if (out.length) out[out.length - 1].push(e.querySelector('b').textContent); } return out.map(([h, ...x]) => [h, ...x.sort()]); });
  const want = [['Lists 2', 'Groceries', 'To do'], ['Notebooks 1', 'Recipes'], ['Budgets 2', 'Egypt budget', 'January spending']];
  // under All, inside the section, which keeps its one heading
  assert.deepEqual(await sections(q), want); assert.equal(await q.locator('.home-label.k-shared').count(), 1);
  await q.click('.home-filter .chip[data-filter="shared"]');
  assert.deepEqual(await sections(q), want); assert.equal(await q.locator('.home-label').count(), 1);
  // the sort works inside each kind
  await q.click('#homeSortBtn'); await q.click('#sortSheet [data-sort="nameZ"]');
  assert.deepEqual(await q.locator('.home-row b').allTextContents(), ['To do', 'Groceries', 'Recipes', 'January spending', 'Egypt budget']);
  // a search counts what it finds, and one kind left needs no second heading
  await q.fill('#homeSearch', 'budget'); assert.equal(await q.locator('.home-row').count(), 1); assert.equal(await q.locator('.home-sublabel').count(), 0);
  await q.fill('#homeSearch', '');
  const view = async f => { await q.click('#homeViewBtn'); await f(); await q.click('#viewDone'); await q.locator('#viewSheet').waitFor({ state: 'detached' }); };
  for (const [layout, n] of [['compact', 3], ['grid', 3], ['cards', 3], ['recent', 0], ['rows', 3]]){
    await view(() => q.click(`.vw-lay[data-layout="${layout}"]`)); assert.equal(await q.locator('.home-sublabel').count(), n, layout);
  }
  // not when grouping is turned off in the View menu
  await view(() => q.locator('#view_group').setChecked(false)); assert.equal(await q.locator('.home-sublabel').count(), 0); assert.equal(await q.locator('.home-row').count(), 5);
  // only lists shared: as before
  await r.reload(); await r.locator('.home-row.shared').nth(1).waitFor(); assert.equal(await r.locator('.home-sublabel').count(), 0);
  await close(p, q, r);
});

test('HOME-11 pin my own and shared things to the top of My pocket: from ⋯, from the pin beside a shared name, or several at once; kept in the account', async () => {
  const p = await person('Noura Fahd', { list: 'Groceries' });
  await newBudget(p, 'Home money', { limit: '500' }); await newNotebook(p, 'Recipes'); await newList(p, 'Trip', 'packing');
  const o = await person('Amal Fahd', { list: 'Amal list' }); await newBudget(o, 'Egypt budget');
  await share(o, p.email, { role: 'view', open: ['Egypt budget'] }); await closeShare(o);
  await p.reload(); await p.locator('body.home').waitFor(); await p.locator('.home-row.shared').waitFor();
  const pinned = () => p.locator('.home-label.k-pinned + * .home-row b').allTextContents();
  const row = n => p.locator('.home-row', { hasText: n });
  assert.equal(await p.locator('.home-label.k-pinned').count(), 0);
  // my own: in its ⋯ menu
  await row('Home money').locator('.home-edit').click(); await p.click('#lPin');
  await p.locator('#status', { hasText: 'Home money is pinned' }).waitFor();
  assert.deepEqual(await pinned(), ['Home money']); assert.equal(await row('Home money').count(), 1); assert.equal(await p.locator('.home-label.k-budget').count(), 0);
  // a shared one (view only is enough): the pin beside its name
  await row('Egypt budget').locator('.home-open').click(); await p.click('#pinListBtn'); await p.locator('#pinListBtn[aria-pressed="true"]').waitFor();
  await p.click('#switcher .person >> nth=0'); await p.locator('.home-label.k-pinned').waitFor();
  assert.deepEqual(await pinned(), ['Home money', 'Egypt budget']); assert.equal(await p.locator('.home-label.k-shared').count(), 0);
  // several at once: Edit beside Pinned; the same sheet is in the View menu
  await p.click('#pinEdit'); assert.match(await text(p, '.pin-sub'), /2 of 10/);
  // by kind, with the pinned ones first in each; the search finds by name or by who shared it
  const kinds = () => p.locator('.pin-group').evaluateAll(gs => gs.map(g => [[...g.querySelectorAll('.home-sublabel span')].map(x => x.textContent).join(' '), ...[...g.querySelectorAll('.pin-row b')].map(b => b.textContent)]));
  assert.deepEqual(await kinds(), [['Lists 2', 'Groceries', 'Trip'], ['Notebooks 1', 'Recipes'], ['Budgets 2', 'Home money', 'Egypt budget']]);
  await p.fill('#pinSearch', 'egy'); assert.deepEqual(await kinds(), [['Budgets 1', 'Egypt budget']]);
  await p.fill('#pinSearch', 'amal'); assert.deepEqual(await kinds(), [['Budgets 1', 'Egypt budget']]);
  await p.fill('#pinSearch', 'zzz'); assert.match(await text(p, '.pin-body'), /Nothing matches/);
  await p.keyboard.press('Escape'); assert.equal(await p.inputValue('#pinSearch'), ''); assert.equal((await kinds()).length, 3);   // Esc empties it first
  // pinning while searching keeps what was typed
  await p.fill('#pinSearch', 'trip'); await p.locator('.pin-row').click(); assert.match(await text(p, '.pin-sub'), /3 of 10/); assert.equal(await p.inputValue('#pinSearch'), 'trip');
  await p.locator('.pin-row').click(); assert.match(await text(p, '.pin-sub'), /2 of 10/); await p.fill('#pinSearch', '');
  await p.locator('.pin-row', { hasText: 'Recipes' }).click(); await p.locator('.pin-row', { hasText: 'Home money' }).click();
  assert.match(await text(p, '.pin-sub'), /2 of 10/); await p.click('#pinDone');
  assert.deepEqual(await pinned(), ['Egypt budget', 'Recipes']);
  await p.click('#homeViewBtn'); assert.match(await text(p, '#viewPins'), /2\/10/); await p.click('#viewPins'); await p.locator('#pinSheet').waitFor(); await p.keyboard.press('Escape');
  // a kind's tile still counts it, and shows it first with a small pin; headings count what is under them
  await p.click('.home-filter .chip[data-filter="notes"]'); assert.equal(await p.locator('.home-row.pinned .home-pin').count(), 1); assert.match(await text(p, '.home-label'), /Notebooks\s*1/);
  await p.click('.home-filter .chip[data-filter="all"]');
  // in every layout, and with grouping off
  for (const layout of ['compact', 'grid', 'cards', 'shelves', 'recent', 'rows']){
    await p.click('#homeViewBtn'); await p.click(`.vw-lay[data-layout="${layout}"]`); await p.click('#viewDone');
    assert.deepEqual(await pinned(), ['Egypt budget', 'Recipes'], layout); assert.equal(await p.locator('.home-row').count(), 5, layout);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), layout);
  }
  await p.click('#homeViewBtn'); await p.locator('#view_group').setChecked(false); await p.click('#viewDone');
  assert.deepEqual(await pinned(), ['Egypt budget', 'Recipes']); assert.match(await text(p, '.home-label.k-rest'), /Everything else/);
  // kept in the account: there after a reload without this phone's own settings; the owner sees nothing of it
  await sleep(600); await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('listsHomeView')).forEach(k => localStorage.removeItem(k)));
  await p.reload(); await p.locator('.home-label.k-pinned').waitFor(); await p.waitForFunction(() => document.querySelectorAll('.home-label.k-pinned + * .home-row').length === 2);
  assert.deepEqual(await pinned(), ['Egypt budget', 'Recipes']);
  await o.reload(); await o.locator('body.home').waitFor(); await sleep(500); assert.equal(await o.locator('.home-label.k-pinned').count(), 0);
  // archived leaves the pinned ones, and comes back pinned
  await row('Recipes').locator('.home-edit').click(); await p.click('#lArchive'); await p.locator('.home-filter .chip[data-filter="archived"]').waitFor();
  assert.deepEqual(await pinned(), ['Egypt budget']);
  await p.click('.home-filter .chip[data-filter="archived"]'); await p.click('.home-restore'); await p.locator('.home-label.k-pinned').waitFor();
  assert.deepEqual(await pinned(), ['Egypt budget', 'Recipes']);
  await close(p, o);
});

test('HOME-12 at most ten things are pinned: then the others wait until one is unpinned; also in Arabic on a small phone', async () => {
  const p = await person('هدى سالم', { lang: 'ar', list: 'قائمة 0' });
  for (let i = 1; i <= 10; i++) await newList(p, 'قائمة ' + i, 'todo');
  await p.setViewportSize({ width: 320, height: 640 }); await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  await p.click('#homeViewBtn'); await p.click('#viewPins');
  for (let i = 0; i < 10; i++) await p.locator('.pin-row').nth(i).click();
  assert.match(await text(p, '.pin-sub'), /10 من 10/); assert.match(await text(p, '.pin-sub.full'), /كحد أقصى/);
  assert.equal(await p.locator('.pin-row:disabled').count(), 1); assert.equal(await p.locator('.pin-row').nth(10).isDisabled(), true);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('#pinDone'); assert.equal(await p.locator('.home-label.k-pinned + * .home-row').count(), 10);
  // the same limit from a list's own menu
  const left = p.locator('.home-row:not(.home-label.k-pinned + * .home-row)');
  await left.locator('.home-edit').click(); await p.click('#lPin'); await p.locator('#status.warn', { hasText: 'كحد أقصى' }).waitFor();
  await p.locator('.home-label.k-pinned + * .home-row').first().locator('.home-edit').click(); assert.match(await text(p, '#lPin'), /إلغاء التثبيت/); await p.click('#lPin');
  await p.waitForFunction(() => document.querySelectorAll('.home-label.k-pinned + * .home-row').length === 9);
  await close(p);
});

test('HOME-13 my own things have the pin beside their name too, whatever the kind; the row still fits a small phone', async () => {
  const p = await person('Huda Salem', { list: 'Groceries' }), pin = p.locator('#pinListBtn');
  const pinned = () => p.locator('.home-label.k-pinned + * .home-row b').allTextContents();
  const row = n => p.locator('.home-row', { hasText: n });
  await newBudget(p, 'Home money', { limit: '500' });
  await pin.click(); await p.locator('#status', { hasText: 'Home money is pinned' }).waitFor(); assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  // the ✎ beside it says the same
  await p.click('#editListBtn'); assert.match(await text(p, '#lPin'), /Unpin/); await p.keyboard.press('Escape');
  await newNotebook(p, 'Recipes'); assert.equal(await pin.getAttribute('aria-pressed'), 'false'); await pin.click(); await p.locator('#pinListBtn[aria-pressed="true"]').waitFor();
  for (const width of [320, 390, 1000]){
    await p.setViewportSize({ width, height: 700 });
    const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, name: document.querySelector('.ls-switch .ln').clientWidth, out: [...document.querySelectorAll('#listbar > *')].some(b => b.getBoundingClientRect().right > document.querySelector('#listbar').getBoundingClientRect().right) }));
    assert.ok(m.over <= 0 && !m.out && m.name >= (width < 390 ? 40 : 55), width + ' ' + JSON.stringify(m));
  }
  await p.click('#homeBtn'); await p.locator('.home-label.k-pinned').waitFor(); assert.deepEqual(await pinned(), ['Home money', 'Recipes']);
  // the same tap unpins; kept in the account
  await row('Home money').locator('.home-open').click(); await p.locator('#pinListBtn[aria-pressed="true"]').click(); await p.locator('#pinListBtn[aria-pressed="false"]').waitFor();
  await sleep(600); await p.reload(); await p.locator('#pinListBtn[aria-pressed="false"]').or(p.locator('.home-label.k-pinned')).first().waitFor();
  if (await p.locator('#homeBtn').isVisible()) await p.click('#homeBtn');
  await p.locator('.home-label.k-pinned').waitFor(); assert.deepEqual(await pinned(), ['Recipes']);
  await close(p);
});

test('HOME-06 Arabic: the + of a chosen kind sits at the left end of its heading, is big enough to tap and fits a small phone', async () => {
  const p = await person('هدى', { lang: 'ar', list: 'مشتريات' });
  await p.setViewportSize({ width: 320, height: 640 });
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  await p.click('.home-filter .chip[data-filter="list"]');
  assert.equal(await p.getAttribute('#homeKindAdd', 'aria-label'), 'قائمة جديدة');
  const add = await p.locator('#homeKindAdd').boundingBox(), name = await p.locator('.home-label > span').first().boundingBox();
  assert.ok(add.x < name.x && add.x >= 0 && add.x < 40, 'the + should be at the left end');
  // the circle is small (v174), but a tap up to 21px from its middle, each way, still lands on it
  assert.deepEqual(await p.locator('#homeKindAdd').evaluate(e => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [[0, -21], [0, 21], [-21, 0], [21, 0]].map(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) === e);
  }), [true, true, true, true]);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await close(p);
});

test('HOME-02 the home page shows 20 at a time with Previous and Next', async () => {
  const p = await person('Nour Saleh', { list: 'List 01' });
  for (let k = 2; k <= 22; k++) await newList(p, 'List ' + String(k).padStart(2, '0'), 'general');
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  assert.equal(await p.locator('.home-row').count(), 20);
  assert.match(await text(p, '.home-range'), /1–20 of 22/);
  assert.equal(await p.locator('.home-prev').isDisabled(), true);
  await p.click('.home-next');
  assert.equal(await p.locator('.home-row').count(), 2);
  assert.match(await text(p, '.home-range'), /21–22 of 22/);
  assert.equal(await p.locator('.home-next').isDisabled(), true);
  // a search starts again from the first page
  await p.fill('#homeSearch', '21');
  assert.equal(await p.locator('.home-pager').count(), 0);
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['List 21']);
});

test('SRCH-01 search finds items in the open list and lists by name', async () => {
  const p = await person('Jana Qasem', { list: 'Groceries' });
  await addItems(p, ['2 milk', 'bread']);
  // v142: no 🔍 button; the search box is always open under the open list's tabs, ✕ only while there is text
  assert.equal(await p.locator('#searchBtn').count(), 0);
  assert.ok(await p.locator('header #itemSearch').isVisible());
  assert.ok(await p.locator('#itemSearchBar .sb-x').isHidden());
  // v143: one progress bar, under the tabs and above the search box
  assert.equal(await p.locator('header .progress:visible').count(), 1);
  const barY = (await p.locator('header .progress').boundingBox()).y, boxY = (await p.locator('#itemSearchBar').boundingBox()).y;
  assert.ok(barY < boxY, `bar ${barY} should be above the search box ${boxY}`);
  await p.fill('#itemSearch', 'mil');
  await p.locator('#main', { hasText: /1 found/ }).waitFor();
  await p.click('#itemSearchBar .sb-x');
  assert.equal(await p.inputValue('#itemSearch'), '');
  assert.ok(await p.locator('header #itemSearch').isVisible());
  await newNotebook(p, 'Birthday plans');
  // All lists: one sheet with every list, notebook and budget, and a search box
  await switchList(p, 'Groceries');
  await p.click('#listSearchBtn');
  assert.match(await text(p, '#listPicker'), /Lists · 1[\s\S]*Notebooks · 1/i);
  await p.fill('#listSearch', 'birth');
  assert.equal(await p.locator('#listPicker .lp-row').count(), 1);
  await p.click('#listPicker .lp-row');
  await p.locator('.ltab.on', { hasText: 'Birthday plans' }).waitFor();
  assert.equal(await p.locator('#listPicker').count(), 0);
  await close(p);
});

test('SRCH-02 the search box shows only when there is something to search', async () => {
  const p = await person('Lama Nasser');
  const box = p.locator('#itemSearch'), shown = () => box.waitFor(), gone = () => box.waitFor({ state: 'hidden' });
  // My pocket with only the Reminders page: nothing to search either
  await newReminder(p, 'Call Mum'); await gone(); await p.click('#eSave'); await shown();
  await p.click('#tabHome'); await p.locator('body.home').waitFor(); assert.equal(await p.locator('#homeSearch').count(), 0);
  // a list: none while it's empty, there with the first item, none again once the last item is deleted
  await newList(p, 'Groceries'); await gone();
  await addItems(p, ['milk']); await shown();
  // a search that finds nothing keeps the box, so the words can be cleared
  await p.fill('#itemSearch', 'zzz'); await p.locator('#main', { hasText: /0 found/ }).waitFor(); assert.ok(await box.isVisible());
  await p.click('#itemSearchBar .sb-x'); await item(p, 'milk').waitFor(); assert.ok(await box.isVisible());
  // History is empty, so nothing to search there
  await p.click('#mHist'); await gone(); await p.click('#mPlan'); await shown();
  // every other kind starts without it
  await newNotebook(p, 'Ideas'); await gone();
  await writeNote(p, 'Trip', 'pack a bag'); await shown();
  await p.click('#mHist'); await shown(); await p.click('#mPlan');
  await newBudget(p, 'December'); await gone();
  await spend(p, 'Taxi', '20'); await shown();
  await newSplit(p, 'Dinner'); await gone();
  await newWeight(p, 'My weight'); await gone();
  await weighIn(p, '80'); await shown();
  await newCollect(p, 'Gift'); await gone();
  await newCircle(p, 'Company circle', '1000'); await gone();
  await addMember(p, 'Omar'); await shown();
  // back in a list that has things
  await switchList(p, 'Groceries'); await shown();
  await item(p, 'milk').locator('.body').click(); await p.click('#eDel'); await gone();
  await p.click('#tabHome'); await p.locator('#homeSearch').waitFor();
  await close(p);
});

test('LANG-01 the app works in Arabic: right to left, Arabic digits, + New menu', async () => {
  const p = await person('سارة علي', { lang: 'ar', list: 'بقالة' });
  assert.equal(await p.evaluate(() => document.documentElement.dir), 'rtl');
  await addItems(p, ['حليب ٢ - كامل الدسم']);
  const milk = item(p, 'حليب');
  assert.equal((await milk.locator('.qty span').innerText()).trim(), '2');
  await openNew(p);
  assert.match(await text(p, '#newSheet'), /ماذا تريد أن تنشئ؟[\s\S]*قائمة[\s\S]*دفتر ملاحظات/);
  await close(p);
});

test('THEME-01 the App colour page offers thirty colours; the choice changes the app and its preview, and stays after a reload', async () => {
  const p = await person('Lina Haddad', { list: 'Groceries' });
  const accent = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--green').trim());
  assert.equal(await accent(), '#0284c7');                          // Ocean is the default
  await p.click('#userBtn');
  // the account page only names the colour; the colours are on a page of their own
  assert.match(await text(p, '#uColor'), /App colour\s*Ocean/);
  assert.equal(await p.locator('#userSheet .theme-swatch').count(), 0);
  await p.click('#uColor');
  const names = await p.locator('#userSheet .theme-swatch').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
  assert.equal(names.length, 30); assert.equal(new Set(names).size, 30);
  for (const n of ['Ocean', 'Cobalt', 'Lavender', 'Cherry', 'Pumpkin', 'Leaf', 'Mustard', 'Graphite']) assert.ok(names.includes(n), n);
  // six to a row, each big enough for a finger
  const boxes = await p.locator('#userSheet .theme-swatch').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.top), r.width, r.height]; }));
  assert.equal(new Set(boxes.map(b => b[0])).size, 5); assert.ok(boxes.every(b => b[1] >= 44 && b[2] >= 44));
  assert.equal(await p.getAttribute('#userSheet .theme-swatch[data-theme="ocean"]', 'aria-checked'), 'true');
  // every colour has its own logo, and white words on it can be read
  const bad = await p.evaluate(async () => {
    const T = window.TickwiseThemes, out = [];
    const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    for (const n of T.ORDER){
      if (!(await fetch(`icons/theme-${n}.svg`)).ok) out.push(n + ' logo');
      for (const c of [T.THEMES[n].a, T.THEMES[n].da]) if (c && 1.05 / (lum(c) + 0.05) < 3.8) out.push(n + ' ' + c);
    }
    return out;
  });
  assert.deepEqual(bad, []);
  await p.click('#userSheet .theme-swatch[data-theme="green"]');
  assert.equal(await accent(), '#1f8a5b');
  assert.match(await text(p, '#userSheet .theme-hint'), /Green colour is on/);
  assert.equal(await text(p, '#userSheet .theme-cur'), 'Green');
  assert.equal(await p.locator('.look-pv .lk-new').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(31, 138, 91)');
  assert.equal(await p.getAttribute('#userSheet .theme-swatch[data-theme="green"]', 'aria-checked'), 'true');
  // back to the account page, which names the new colour
  await p.click('#lookBack'); assert.match(await text(p, '#uColor'), /Green/);
  await p.reload(); await p.waitForSelector('#userBtn');
  assert.equal(await accent(), '#1f8a5b');
  assert.match(await p.getAttribute('img.logo', 'src') || '', /theme-green\.svg/);
  await close(p);
});

test('THEME-04 the App colour page shows a small picture of the app; Light / Dark / Auto changes the page and stays after a reload', async () => {
  const p = await person('Hala Mansour', { list: 'Groceries' });
  await p.emulateMedia({ colorScheme: 'light' });
  const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await bg();
  await p.click('#userBtn'); assert.match(await text(p, '#uMode'), /Light or dark\s*Auto/);
  await p.click('#uMode');
  assert.match(await text(p, '.look-pv'), /My pocket[\s\S]*New[\s\S]*All[\s\S]*Notebooks[\s\S]*Milk[\s\S]*Bread/);
  assert.match(await text(p, '#userSheet .theme-top >> nth=0'), /Ocean[\s\S]*30 colours/);
  assert.ok(await p.evaluate(() => { const a = document.querySelector('.look-pv').getBoundingClientRect(), b = document.querySelector('.lk-bar').getBoundingClientRect(); return b.top > a.top && b.bottom < a.bottom && b.width < a.width; }));
  assert.deepEqual((await p.locator('#userSheet .mode-card').allInnerTexts()).map(s => s.trim()), ['Auto', 'Light', 'Dark']);
  assert.equal(await p.getAttribute('#userSheet .mode-card[data-mode="auto"]', 'aria-checked'), 'true');
  await p.click('#userSheet .mode-card[data-mode="dark"]');
  assert.match(await text(p, '#userSheet'), /dark look is on/);
  assert.equal(await bg(), 'rgb(18, 23, 20)');
  assert.equal(await p.getAttribute('html', 'data-theme'), 'dark');
  await p.reload(); await p.waitForSelector('#userBtn');
  assert.equal(await bg(), 'rgb(18, 23, 20)');                     // kept on this device
  // Light wins over a dark phone
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.click('#userBtn'); await p.click('#uMode'); await p.click('#userSheet .mode-card[data-mode="light"]');
  assert.equal(await bg(), light);
  // Auto follows the phone again
  await p.click('#userSheet .mode-card[data-mode="auto"]');
  assert.equal(await bg(), 'rgb(18, 23, 20)');
  assert.equal(await p.getAttribute('html', 'data-theme'), null);
  await p.emulateMedia({ colorScheme: 'light' });
  assert.equal(await bg(), light);
  await close(p);
});

test('MENU-01 the account menu: edit the name in place, pick a language; Sharing and + New stay put beside the list switcher', async () => {
  const p = await person('Rana Saeed', { list: 'Groceries' });
  for (const n of ['Weekend jobs', 'Trip ideas', 'Birthday party']) await newList(p, n);
  // one switcher shows the open list and how many there are; + New sits beside it
  assert.equal(await p.locator('#listbar > #newBtn').count(), 1);
  assert.equal(await p.locator('#listbar .ltab[data-list]').count(), 1);
  assert.match(await text(p, '#listSearchBtn'), /Birthday party[\s\S]*Shopping/);
  await p.click('#userBtn');
  assert.equal(await p.locator('#uName').count(), 0);
  await p.click('#uEdit'); await p.fill('#uName', 'Rana S. Saeed'); await p.click('#uSave');
  await p.locator('#userSheet .umsg', { hasText: 'Saved' }).waitFor();
  assert.match(await text(p, '#userSheet .u-head'), /Rana S\. Saeed/);
  assert.equal(await p.locator('#uName').count(), 0);
  assert.equal(await p.getAttribute('#userSheet .u-seg .seg-b.on', 'lang'), 'en');
  await p.click('#uLang'); await p.waitForFunction(() => document.documentElement.dir === 'rtl');
  await close(p);
});

test('THEME-02 in Arabic the colours have Arabic names', async () => {
  const p = await person('ليلى حداد', { lang: 'ar', list: 'بقالة' });
  await p.click('#userBtn');
  assert.match(await text(p, '#uColor'), /لون التطبيق\s*أزرق/); await p.click('#uColor');
  const names = await p.locator('#userSheet .theme-swatch').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
  assert.equal(new Set(names).size, 30); assert.ok(names.every(n => /^[\u0600-\u06FF ]+$/.test(n)), names.join());
  await p.click('#userSheet .theme-swatch[data-theme="plum"]');
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--green').trim()), '#8b3fd9');
  await p.click('#userSheet .theme-swatch[data-theme="navy"]');
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--green').trim()), '#1e3a8a');
  assert.match(await text(p, '#userSheet'), /تم تفعيل اللون كحلي/);
  await close(p);
});

test('THEME-03 in every colour, light and dark, the budget bar keeps its own green / orange / red and stays readable', async () => {
  const p = await person('Yara Nassar');
  await p.clock.setFixedTime(new Date(2026, 11, 15, 12));   // 15 December: 48% is normal
  await p.reload(); await p.locator('#main').waitFor();
  await newBudget(p, 'Food', { limit: '100' });
  // contrast of the level text on the card, and the bar colour, in each theme
  const check = () => p.evaluate(() => {
    const T = window.TickwiseThemes, rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const out = {};
    for (const n of T.ORDER){
      T.apply(n);
      const card = getComputedStyle(document.querySelector('.budget-card')).backgroundColor;
      out[n] = { bar: getComputedStyle(document.querySelector('.budget-card .bc-bar i')).backgroundColor,
                 ink: contrast(getComputedStyle(document.getElementById('budgetPct')).color, card) };
    }
    T.apply(T.current());
    return out;
  });
  const expect = async (want, scheme) => {
    const got = await check();
    assert.equal(Object.keys(got).length, 30);
    for (const [n, v] of Object.entries(got)){
      assert.equal(v.bar, want, `${scheme} ${n} bar`);
      assert.ok(v.ink >= 3, `${scheme} ${n} level text contrast ${v.ink.toFixed(2)}`);
    }
  };
  await spend(p, 'Bread', '20'); await p.locator('.budget-card.lvl-ok').waitFor();
  await expect('rgb(22, 163, 74)', 'light ok');
  await spend(p, 'Meat', '60'); await p.locator('.budget-card.lvl-warn').waitFor();
  await expect('rgb(240, 140, 0)', 'light warn');
  await p.emulateMedia({ colorScheme: 'dark' });
  await expect('rgb(245, 158, 11)', 'dark warn');
  await spend(p, 'Fish', '30'); await p.locator('.budget-card.lvl-high').waitFor();
  await expect('rgb(217, 83, 79)', 'dark high');
  await p.emulateMedia({ colorScheme: 'light' });
  await expect('rgb(217, 83, 79)', 'light high');
  await close(p);
});

test('LIST-01 the owner can delete their only list, and an empty account offers + Create your first one, naming all four kinds', async () => {
  const p = await person('Adam Hijazi', { list: 'Groceries' });
  await p.click('#editListBtn'); await p.click('#lDel'); await p.click('#lDelYes');
  await p.locator('#createFirstList').waitFor();
  assert.match(await text(p, '#createFirstList'), /Create your first one/);
  assert.match(await text(p, '.no-lists'), /lists, notebooks, budgets or split costs yet/);
  assert.equal(await p.locator('.ltab[data-list]').count(), 0);
  await p.reload(); await p.locator('#createFirstList').waitFor();
  await close(p);
});

test('LIST-02 a new account starts with no lists, notebooks, budgets or split costs, even after a reload', async () => {
  const p = await person('Nadia Karam');
  await p.locator('#createFirstList').waitFor();
  assert.match(await text(p, '#main'), /You don’t have any lists, notebooks, budgets or split costs yet/);
  assert.equal(await p.locator('.ltab[data-list]').count(), 0, 'no Main list tab');
  assert.equal(await p.locator('#addbar').isVisible(), false, 'nothing to add items to');
  assert.equal(await p.locator('#itemSearch').isVisible(), false);
  assert.equal(await p.locator('.mode').isVisible(), false, 'no List / Shop / History tabs');
  assert.equal(await p.locator('.progress').isVisible(), false);
  assert.doesNotMatch(await text(p, '#title'), /Main list/);
  await p.reload(); await p.locator('#createFirstList').waitFor();
  assert.equal(await p.locator('.ltab[data-list]').count(), 0);
  // the first list can be called "Main list" if they like, and items go straight in
  await p.click('#createFirstList'); await p.click('#newListBtn');
  await p.fill('#lName', 'Main list'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'Main list' }).waitFor();
  await addItems(p, ['milk']);
  await item(p, 'milk').waitFor();
  assert.equal(await p.locator('.ltab[data-list]').count(), 1);
  await close(p);
});

test('LIST-03 in Arabic, a new account starts empty and can begin with a notebook', async () => {
  const p = await person('ليلى حسن', { lang: 'ar' });
  await p.locator('#createFirstList').waitFor();
  assert.match(await text(p, '#main'), /ليس لديك أي قوائم أو دفاتر أو ميزانيات أو تقسيم مصاريف بعد/);
  assert.equal(await p.locator('.ltab[data-list]').count(), 0);
  await p.click('#createFirstList'); await p.click('#newNotebookBtn');
  await p.fill('#lName', 'أفكار'); await p.click('#lSave');
  await p.locator('#newNoteBtn').waitFor();
  assert.equal(await p.locator('.ltab[data-list]').count(), 1);
  await close(p);
});

// ---- in-app notifications (notifications.js, server/Actions/Actions.Inbox.cs) ----
const bellCount = async p => { const b = p.locator('#bellBtn .bell-n'); return (await b.count()) ? (await b.innerText()) : ''; };

test('NOTIF-01 sharing a list tells the other person: the bell shows 1, the panel says who and what', async () => {
  const sara = await person('Dana Fares', { list: 'Groceries' }), omar = await person('Karim Nasser');
  assert.equal(await bellCount(omar), '');
  await share(sara, omar.email, { role: 'edit' }); await closeShare(sara);
  await omar.locator('#bellBtn .bell-n', { hasText: '1' }).waitFor({ timeout: 15000 });
  assert.equal(await bellCount(sara), '');   // not told about her own share
  await omar.click('#bellBtn');
  const row = omar.locator('#inboxSheet .n-row.unread');
  assert.match(await row.innerText(), /Dana Fares shared the list 🛒 Groceries with you\. You can add and change things\./);
  // tapping it opens the list and marks it read
  await row.click();
  await omar.locator('.ltab.on', { hasText: 'Groceries' }).waitFor({ timeout: 10000 });
  await omar.locator('#bellBtn:not(.has-new)').waitFor();
  await close(sara, omar);
});

test('ASSIGN-01 give an item to someone on the list: they see "Me" on it and get a notification', async () => {
  const ann = await person('Ann Haddad', { list: 'Groceries' }), bob = await person('Bob Saleh');
  await share(ann, bob.email, { role: 'edit' }); await closeShare(ann);
  await addItems(ann, ['milk']);
  await item(ann, 'milk').locator('.body').click();
  await ann.locator('#eWhoBox:not(.hidden)').waitFor();
  assert.deepEqual(await ann.locator('#eWho .chip').allInnerTexts(), ['Anyone', 'Me', 'Bob Saleh']);
  await ann.click('#eWho .chip >> text=Bob Saleh'); await ann.click('#eSave');
  await item(ann, 'milk').locator('.assignee', { hasText: 'Bob' }).waitFor();
  await bob.locator('#bellBtn .bell-n', { hasText: '3' }).waitFor({ timeout: 15000 });
  await bob.click('#bellBtn');
  await bob.locator('#inboxSheet .n-row', { hasText: 'Ann Haddad gave you Milk in 🛒 Groceries' }).waitFor();
  await bob.locator('#inboxSheet .n-row', { hasText: 'gave you' }).click();
  await item(bob, 'milk').locator('.assignee.mine', { hasText: 'Me' }).waitFor({ timeout: 10000 });
  // a list nobody else edits has no "Who gets it"
  await newList(ann, 'Just me');
  await addItems(ann, ['tea']); await item(ann, 'tea').locator('.body').click();
  await ann.locator('#sheet:not(.hidden)').waitFor(); await sleep(800);
  assert.ok(await ann.locator('#eWhoBox').isHidden());
  await close(ann, bob);
});

test('NOTIF-02 sharing a notebook says notebook, and view-only says so', async () => {
  const sara = await person('Rana Odeh'), omar = await person('Sami Zaid');
  await newNotebook(sara, 'Recipes');
  await share(sara, omar.email, { role: 'view' }); await closeShare(sara);
  await omar.locator('#bellBtn .bell-n').waitFor({ timeout: 15000 });
  await omar.click('#bellBtn');
  assert.match(await text(omar, '#inboxSheet .n-row'), /Rana Odeh shared the notebook 📝 Recipes with you\. You can view it\./);
  await close(sara, omar);
});

test('NOTIF-03 items added in a row are one notification for the owner; mark all as read clears the badge', async () => {
  const sara = await person('Hala Saleh', { list: 'Groceries' }), omar = await person('Yousef Amin');
  await share(sara, omar.email, { role: 'edit' }); await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await openShared(omar, 'Hala Saleh', 'Groceries');
  await addItems(omar, ['milk', 'eggs', 'bread', 'tea']);
  await sara.locator('#bellBtn .bell-n', { hasText: '1' }).waitFor({ timeout: 15000 });
  await sara.click('#bellBtn');
  assert.match(await text(sara, '#inboxSheet .n-row'), /Yousef Amin added Milk, Eggs, Bread and 1 more to 🛒 Groceries/i);
  await sara.click('#inboxMarkAll');
  await sara.locator('#inboxSheet .n-row.unread').waitFor({ state: 'detached' });
  assert.equal(await bellCount(sara), '');
  await sara.click('#inboxClose');
  await close(sara, omar);
});

test('NOTIF-04 a new note opens from its notification', async () => {
  const sara = await person('Mona Aziz'), omar = await person('Adel Fawzi');
  await newNotebook(sara, 'Trip');
  await share(sara, omar.email, { role: 'edit' }); await closeShare(sara);
  await omar.reload(); await omar.locator('#main').waitFor();
  await openShared(omar, 'Mona Aziz', 'Trip');
  await writeNote(omar, 'Hotels', 'Book by Friday');
  await sara.locator('#bellBtn .bell-n').waitFor({ timeout: 15000 });
  // leave the notebook first, so the tap has to open it
  await newList(sara, 'Groceries');
  await sara.click('#bellBtn');
  const row = sara.locator('#inboxSheet .n-row', { hasText: 'Hotels' });
  assert.match(await row.innerText(), /Adel Fawzi wrote a new note “Hotels” in 📝 Trip/);
  await row.click();
  await sara.locator('#nTitle').waitFor({ timeout: 10000 });
  assert.equal(await sara.locator('#nTitle').inputValue(), 'Hotels');
  await close(sara, omar);
});

test('NOTIF-05 Arabic: the panel reads right to left in Arabic', async () => {
  const sara = await person('Dana Fares', { list: 'Groceries' }), omar = await person('Karim Nasser', { lang: 'ar' });
  await share(sara, omar.email, { role: 'edit' }); await closeShare(sara);
  await omar.locator('#bellBtn .bell-n').waitFor({ timeout: 15000 });
  await omar.click('#bellBtn');
  assert.equal(await text(omar, '#inboxTitle'), 'الإشعارات');
  assert.match(await text(omar, '#inboxSheet .n-row'), /Dana Fares شارك معك القائمة 🛒 Groceries/);
  await close(sara, omar);
});

// ---- budgets: amounts with a name, added up against an optional limit ----
async function newBudget(p, name, { limit = '', currency = '' } = {}){
  await openNew(p); await p.click('#newBudgetBtn');
  await p.fill('#lName', name); if (limit) await p.fill('#lLimit', limit); if (currency) await p.fill('#lCurrency', currency);
  await p.click('#lSave'); await p.locator('#addAmount:not(.hidden)').waitFor();
}
async function spend(p, name, amount){
  await p.fill('#addInput', name); if (amount != null) await p.fill('#addAmount', amount);
  await p.press(amount != null ? '#addAmount' : '#addInput', 'Enter'); await sleep(150);
}
const entry = (p, name) => p.locator('#main .item.entry').filter({ hasText: name }).first();

test('BUD-08 new categories, show only one category, and amounts left out of the totals for everyone', async () => {
  const owner = await person('Rana Saleh'), sami = await person('Sami Haddad');
  await newBudget(owner, 'December', { limit: '1000', currency: 'SAR' });
  await share(owner, sami.email, { role: 'edit' }); await closeShare(owner);
  await spend(owner, 'Groceries at the supermarket', '300'); await spend(owner, 'Cinema', '100');
  await spend(owner, 'Netflix', '50'); await spend(owner, 'Birthday gift', '150');
  // the new categories are guessed from the name
  assert.match(await entry(owner, 'Netflix').innerText(), /📺/);
  assert.match(await entry(owner, 'Birthday gift').innerText(), /🎁/);
  await owner.locator('#budgetCats .cl-row[data-cat="b_subs"]').waitFor();
  await owner.locator('#budgetCats .cl-row[data-cat="b_gifts"]').waitFor();
  // and offered in the add bar: v146 one button opens a sheet with every category and a search
  await owner.click('#addInput');
  // v149: a few chips (the ones used most here) and More
  assert.ok(await owner.locator('#catPick .chip.cat-chip').count() <= 3);
  assert.match(await text(owner, '#catPick'), /Groceries[\s\S]*More/);
  await owner.click('#catBtn'); await owner.locator('#catSheet').waitFor();
  // the sheet shows the most used first; the rest after "Show all"
  assert.ok(await owner.locator('#catSheet .cat-tile[data-cat^="b_"]').count() <= 8);
  await owner.click('#catShowAll');
  assert.equal(await owner.locator('#catSheet .cat-tile[data-cat^="b_"], #catSheet .cat-tile[data-cat="other"]').count(), 38);
  for (const c of ['Clothes', 'Personal care', 'Travel', 'Charity', 'Pets', 'Learning', 'Stationery', 'Fuel']) assert.ok(await owner.locator('#catSheet .cat-tile', { hasText: c }).count(), c);
  // the search also knows the words that pick a category
  await owner.fill('#catSearch', 'petrol');
  assert.deepEqual(await owner.locator('#catSheet .cat-tile').evaluateAll(ts => ts.map(t => t.dataset.cat)), ['b_fuel']);
  await owner.click('#catSheet .sheet-x');
  // show one category: tap its chip; only its amounts, with what they add up to
  await owner.locator('#catFilter .chip[data-cat="b_fun"]').click();
  await owner.locator('#entriesHead', { hasText: 'Fun' }).waitFor();
  assert.equal(await owner.locator('#main .item.entry').count(), 1);
  assert.match(await text(owner, '#entriesHead'), /1 amount · 100 SAR/);
  // the chart rows work the same; tapping the picked one again shows all
  await owner.locator('#budgetCats .cl-row[data-cat="b_food"]').click();
  await owner.locator('#entriesHead', { hasText: 'Groceries' }).waitFor();
  assert.equal(await owner.locator('#main .item.entry').count(), 1);
  await owner.locator('#budgetCats .cl-row[data-cat="b_food"]').click();
  await owner.locator('#entriesHead', { hasText: 'Spending' }).waitFor();
  assert.equal(await owner.locator('#main .item.entry').count(), 4);
  // leave one amount out of the totals
  assert.match(await text(owner, '#summary'), /400 SAR left of 1,000 SAR/);
  await entry(owner, 'Birthday gift').locator('.body').click();
  await owner.locator('#eCountBox:not(.hidden)').waitFor();
  assert.equal(await owner.locator('#eCount').isChecked(), true);
  await owner.locator('#eCount').uncheck(); await owner.click('#eSave');
  await owner.locator('#budgetLeftOut').waitFor();
  assert.match(await text(owner, '#summary'), /550 SAR left of 1,000 SAR/);
  assert.match(await text(owner, '#budgetLeftOut'), /1 amount left out of the totals: 150 SAR/);
  assert.match(await entry(owner, 'Birthday gift').innerText(), /Not counted/);
  assert.equal(await owner.locator('#budgetCats .cl-row[data-cat="b_gifts"]').count(), 0);
  assert.match(await text(owner, '#budgetCats .donut-mid'), /450/);
  // everyone sharing the budget sees the same
  await sami.reload(); await sami.locator('#main').waitFor();
  await openShared(sami, 'Rana Saleh', 'December');
  await sami.locator('#budgetLeftOut').waitFor({ timeout: 15000 });
  assert.match(await text(sami, '#summary'), /550 SAR left/);
  // and anyone who can edit can count it again
  await sami.click('#countAllBtn');
  await owner.locator('#budgetLeftOut').waitFor({ state: 'detached', timeout: 15000 });
  assert.match(await text(owner, '#summary'), /400 SAR left of 1,000 SAR/);
  // the switch on the row does the same in one tap, and back again
  const sw = entry(owner, 'Cinema').locator('.cnt-sw');
  assert.equal(await sw.getAttribute('aria-checked'), 'true');
  await sw.click();
  await owner.locator('#budgetLeftOut').waitFor();
  assert.equal(await entry(owner, 'Cinema').locator('.cnt-sw').getAttribute('aria-checked'), 'false');
  assert.match(await text(owner, '#summary'), /500 SAR left of 1,000 SAR/);
  await entry(owner, 'Cinema').locator('.cnt-sw').click();
  await owner.locator('#budgetLeftOut').waitFor({ state: 'detached' });
  assert.match(await text(owner, '#summary'), /400 SAR left of 1,000 SAR/);
  // a slice of the chart filters too
  // (a real tap on the ring, just past the top: the biggest slice, Groceries)
  await owner.locator('#budgetCats svg.donut').evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(300);
  const box = await owner.locator('#budgetCats svg.donut').boundingBox(), rr = box.width * 54 / 140, ang = -80 * Math.PI / 180;
  await owner.mouse.click(box.x + box.width / 2 + rr * Math.cos(ang), box.y + box.height / 2 + rr * Math.sin(ang));
  await owner.locator('#entriesHead', { hasText: 'Groceries' }).waitFor();
  assert.equal(await owner.locator('#main .item.entry').count(), 1);
  await owner.click('#catFilterClear');
  await close(owner, sami);
});

test('HELP-08 the help panel: ask box, popular questions, topics by area, then a conversation with a way back', async () => {
  const p = await person('Hana Saleh');
  await p.click('#helpBtn');
  await p.locator('.help-area-h[data-area="share"]').waitFor();
  assert.match(await text(p, '#helpSheet'), /How can we help\?[\s\S]*Popular questions[\s\S]*Browse by topic[\s\S]*Getting started[\s\S]*Sharing and access[\s\S]*3 questions/i);
  // opening a topic area keeps the panel where it was, apart from bringing that area into view
  await p.evaluate(() => { document.getElementById('helpLog').scrollTop = 120; });
  await p.click('.help-area-h[data-area="start"]');
  const top = await p.evaluate(() => document.getElementById('helpLog').scrollTop);
  assert.ok(top >= 100, 'scrollTop ' + top);
  await p.click('.help-area-h[data-area="start"]');
  await p.click('.help-area-h[data-area="share"]');
  assert.equal(await p.locator('.help-area.open .help-q').count(), 3);
  await p.click('.help-area.open .help-q[data-topic="access"]');
  await p.locator('.help-msg.bot', { hasText: /Sharing/ }).waitFor();
  assert.match(await text(p, '.help-msg.me'), /access/i);
  await p.fill('#helpInput', 'how do I change the colour'); await p.click('#helpSend');
  await p.locator('.help-msg.bot', { hasText: /App colour/ }).waitFor();
  assert.equal(await p.inputValue('#helpInput'), '');
  // the new question stays in view with its answer under it (no jump past it to the bottom)
  const pos = await p.evaluate(() => { const log = document.getElementById('helpLog'), me = [...log.querySelectorAll('.help-msg.me')].pop();
    const a = log.getBoundingClientRect(), b = me.getBoundingClientRect();
    return { top: b.top - a.top, atEnd: log.scrollTop + log.clientHeight >= log.scrollHeight - 2 }; });
  // at the top of the panel, or as high as it can go when the answer is short
  assert.ok(pos.top >= 0 && (pos.top < 40 || pos.atEnd), JSON.stringify(pos));
  await p.click('#helpBack');
  await p.locator('.help-hero').waitFor();
  await close(p);
});

test('HELP-09 the help panel covers what came in v94-v97: archive, due dates and repeats, phone notifications, units, recipes, templates, photos and budget breakdown', async () => {
  const p = await person('Lama Odeh');
  await p.click('#helpBtn');
  await p.locator('.help-area-h[data-area="dates"]').waitFor();
  assert.match(await text(p, '.help-area-h[data-area="dates"]'), /Reminders and repeating\s*3 questions/);
  await p.click('.help-area-h[data-area="dates"]');
  assert.deepEqual(await p.locator('.help-area.open .help-q').evaluateAll(b => b.map(x => x.dataset.topic)), ['due', 'reminders', 'repeat']);
  await p.click('.help-area-h[data-area="dates"]');
  for (const [area, topics] of [['start', ['templates', 'archive']], ['lists', ['units', 'assign', 'recipe', 'photos', 'attachments']], ['budget', ['budget-extras', 'budget-leave-out']], ['notif', ['push']]]){
    await p.click(`.help-area-h[data-area="${area}"]`);
    const ids = await p.locator('.help-area.open .help-q').evaluateAll(b => b.map(x => x.dataset.topic));
    for (const t of topics) assert.ok(ids.includes(t), area + ' has ' + t);
    await p.click(`.help-area-h[data-area="${area}"]`);
  }
  // asked in words
  for (const [q, a] of [['remind me to pay the rent tomorrow', /live on your Reminders page/], ['how do I put away an old list', /tap Archive/], ['can I add a picture of the cheese', /Add photo/],
    ['notifications on my phone lock screen', /Phone notifications/], ['spending by category in our budget', /pie chart/], ['who paid for what and who owes whom', /Add expense/], ['remind me every hour until I take the medicine', /Remind me again/]]){
    await p.fill('#helpInput', q); await p.click('#helpSend');
    await p.locator('.help-msg.bot').last().filter({ hasText: a }).waitFor();
  }
  // a question in Arabic finds the same topic (answered in the app's language, English here)
  await p.fill('#helpInput', 'كيف أضيف صورة للغرض'); await p.click('#helpSend');
  await p.locator('.help-msg.bot').last().filter({ hasText: /Add photo/ }).waitFor();
  await close(p);
});
test('SITE-01 the website: menu, the nine tools, feature rows with app screens, grouped questions, footer; Arabic swaps the screens', async () => {
  const p = await phone(browser, { lang: 'en' });
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(BASE + '/about/');
  assert.deepEqual((await p.locator('nav .navlinks a').allInnerTexts()).map(s => s.trim()), ['Features', 'How it works', 'Demo', 'Guide', 'FAQ']);
  assert.equal(await p.locator('#features .tool').count(), 9);
  assert.match(await text(p, '#features'), /ONE APP, NINE TOOLS[\s\S]*Split costs[\s\S]*who paid and who it’s split between[\s\S]*Weight tracker[\s\S]*in kg or lb[\s\S]*Collect money[\s\S]*from their bank to yours[\s\S]*Savings circle[\s\S]*draw lots[\s\S]*Contacts[\s\S]*front and back of the card[\s\S]*Reminders[\s\S]*until 8 pm/i);
  assert.equal(await p.locator('.show .row').count(), 13);
  assert.match(await text(p, '.show'), /Know what you’ve spent[\s\S]*Who paid, and who owes whom[\s\S]*Watch your progress, weigh-in by weigh-in[\s\S]*Know who has paid, and how/);
  assert.match(await text(p, '.show'), /Nothing slips through[\s\S]*Show exactly which one/);
  assert.equal(await p.locator('.show .more .mini').count(), 14);
  assert.match(await text(p, '.show .more'), /Recipe to list[\s\S]*Templates[\s\S]*Archive[\s\S]*Phone notifications/);
  assert.equal(await p.locator('#faq .faq-g').count(), 4);
  assert.equal(await p.locator('#faq details').count(), 38);
  assert.match(await text(p, '#faq'), /Can a reminder keep coming until I’ve done it\?/);
  assert.match(await text(p, '#faq'), /How do I collect money from a group, like for a gift\?/);
  // v124: formatted notes and split-costs payments are on the site too
  assert.match(await text(p, '#faq'), /Can I make a note look nicer, with bullets or colours\?[\s\S]*Can we split one cost between only some of us, and record who paid whom back\?/);
  assert.match(await text(p, '#features'), /Headings, bullets, checklists, bold words and colours[\s\S]*Settle with one tap/);
  assert.match(await text(p, '#faq'), /How do we split costs and see who owes whom\?[\s\S]*What happens when we’ve paid each other back\?[\s\S]*How do I keep track of my weight\?[\s\S]*Who sees my weight\?/);
  // v101-v102: My pocket's six layouts and the colour previews with light or dark
  assert.match(await text(p, '#faq'), /Can I change how My pocket looks\?/);
  assert.match(await text(p, '.show'), /Six layouts/);
  assert.match(await text(p, '.show .more'), /Thirty colours, light or dark/);
  // v165: files on a list, joining a savings circle midway and a forgotten password are on the site too
  assert.match(await text(p, '#features'), /up to 3 files on a list/);
  assert.match(await text(p, '.show'), /Someone can join or leave midway/);
  assert.match(await text(p, '#faq'), /Can I add photos or files\?[\s\S]*What if I forget my password, or want to change it\?/);
  // v177: contacts with business cards, and starting a budget's next month early
  assert.match(await text(p, '.show'), /Every business card, easy to find/);
  assert.match(await text(p, '#faq'), /Can I keep people’s numbers and business cards\?/);
  assert.match(await p.locator('[data-i="a15"]').textContent(), /which month you are starting/);
  // v107: the site speaks plain language, naming no hosting or database brands; every row's phone screen is there
  assert.match(await text(p, '.trust-sec'), /kept on Tickwise’s own equipment/);
  assert.doesNotMatch(await text(p, 'body'), /Azure|Firebase|Firestore|server/i);
  for (const src of await p.locator('.show img[data-shot]').evaluateAll(is => is.map(i => i.getAttribute('src')))) assert.equal((await p.request.get(BASE + '/about/' + src)).status(), 200, src);
  assert.match(await text(p, 'footer'), /Product[\s\S]*Help[\s\S]*Terms of use/i);
  assert.match(await p.getAttribute('.hero-art .front img', 'src'), /shots\/en\/items\.jpg$/);
  await p.click('#lang');
  assert.equal(await p.getAttribute('html', 'dir'), 'rtl');
  assert.match(await p.getAttribute('.hero-art .front img', 'src'), /shots\/ar\/items\.jpg$/);
  assert.match(await text(p, '#features h2'), /قوائم ودفاتر وميزانيات وتقسيم مصاريف ومتابعة للوزن/);
  await close(p);
});

test('BUD-01 a budget adds up amounts, shows what is left of the limit and turns red when over', async () => {
  const p = await person('Huda Saleh');
  await p.clock.setFixedTime(new Date(2026, 11, 28, 12));   // late in the month, so the bar colour follows only the percentage
  await p.reload(); await p.locator('#main').waitFor();
  await newBudget(p, 'Pocket money', { limit: '500', currency: 'SAR' });
  assert.equal(await p.locator('#mTick').isVisible(), false, 'no tick tab');
  assert.equal(await text(p, '#mPlan'), 'Spending');
  await spend(p, 'Coffee', '15'); await spend(p, 'Cinema tickets 45'); await spend(p, 'Lunch', '62,50');
  await p.locator('#main .item.entry').nth(2).waitFor();
  assert.equal(await text(p, '#summary'), '377.50 SAR left of 500 SAR');
  assert.match(await text(p, '.budget-card'), /122\.50 SAR/);
  // the spent percentage, and the bars are green under 70%
  assert.equal(await text(p, '#budgetPct'), '25% spent');
  assert.equal(await p.locator('.bc-left b').evaluate(b => getComputedStyle(b).color), await p.locator('#budgetPct').evaluate(b => getComputedStyle(b).color));
  assert.match(await text(p, '#budgetDays'), /^🗓️ (\d+ days? left in|Last day of) [A-Z][a-z]+$/);
  assert.ok((await p.locator('.budget-card').getAttribute('class')).includes('lvl-ok'));
  // only the card's bar: the header's progress bar stays hidden in a budget (v143, it showed the same thing twice)
  assert.equal(await p.locator('header .progress').isVisible(), false);
  assert.match(await entry(p, 'Cinema tickets').locator('.amt').innerText(), /^45 SAR$/);
  // a name without an amount waits for the amount
  await spend(p, 'Book');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'addAmount');
  await p.fill('#addAmount', '400'); await p.press('#addAmount', 'Enter');
  await entry(p, 'Book').waitFor();
  assert.equal(await text(p, '#summary'), '22.50 SAR over the 500 SAR limit');
  assert.equal(await text(p, '#budgetPct'), '105% spent');
  // the amount left/over takes the bar's colour
  assert.equal(await p.locator('.bc-left b').evaluate(b => getComputedStyle(b).color), await p.locator('#budgetPct').evaluate(b => getComputedStyle(b).color));
  assert.ok((await p.locator('.budget-card').getAttribute('class')).includes('lvl-high'));
  assert.ok((await p.locator('.budget-card').getAttribute('class')).includes('over'));
  // change an amount, then delete one
  await entry(p, 'Book').locator('.body').click();
  assert.equal(await text(p, '#eTitle'), 'Edit amount');
  assert.equal(await p.locator('#eCatsBox label').innerText(), 'Category');   // budgets have spending categories
  await p.fill('#eAmount', '100'); await p.click('#eSave');
  await p.evaluate(() => window.scrollTo(0, 0));   // the line under the title hides once the page is scrolled (slim header)
  await p.locator('#summary', { hasText: '277.50 SAR left' }).waitFor();
  assert.equal(await text(p, '#budgetPct'), '45% spent');
  await entry(p, 'Coffee').locator('.body').click(); await p.click('#eDel');
  await p.evaluate(() => window.scrollTo(0, 0));   // the line under the title hides once the page is scrolled (slim header)
  await p.locator('#summary', { hasText: '292.50 SAR left' }).waitFor();
  // still there after a reload (saved on the server)
  await p.reload(); await switchList(p, 'Pocket money');   // the app opens on the home page
  await p.locator('#summary', { hasText: '292.50 SAR left of 500 SAR' }).waitFor();
  assert.equal(await p.locator('#main .item.entry').count(), 3);
  await close(p);
});

test('BUD-04 a note compares spending with the month: on track in green, faster than planned in orange, over the limit in red, with the normal spend by today', async () => {
  const p = await person('Hiba Saleh');
  await p.clock.setFixedTime(new Date(2026, 11, 5, 12));   // 5 December: 5 of 31 days gone
  await p.reload(); await p.locator('#main').waitFor();
  await newBudget(p, 'December spending', { limit: '10000', currency: 'SAR' });
  await spend(p, 'Groceries', '1155.50');
  await p.locator('#budgetPct', { hasText: '12% spent' }).waitFor();
  // on track: a green note says so, with the normal spend by today and what can be spent a day
  const ok = await text(p, '#budgetPace');
  assert.ok((await p.locator('#budgetPace').getAttribute('class')).includes('ok'));
  assert.match(ok, /Your spending is on track/);
  assert.match(ok, /spent 12% of your budget, and 27 of the 31 days of December are still left/);
  assert.match(ok, /Normal spending by today: 1,612\.90 SAR \(16%\)/);
  assert.match(ok, /You can spend about 327\.57 SAR a day/);
  assert.equal(await text(p, '#budgetDays'), '🗓️ 27 days left in December');
  await spend(p, 'Rent', '3344.50');
  await p.locator('#budgetPace:not(.ok)').waitFor();
  // the bars turn orange with the note, even under 70%
  assert.ok((await p.locator('.budget-card').getAttribute('class')).includes('lvl-warn'));
  const note = await text(p, '#budgetPace');
  assert.match(note, /spending faster than planned/);
  assert.match(note, /spent 45% of your budget, and 27 of the 31 days of December are still left/);
  assert.match(note, /Normal spending by today: 1,612\.90 SAR \(16%\)/);
  assert.match(note, /keep to about 203\.70 SAR a day/);
  // over the limit: a red note says by how much
  await spend(p, 'Car', '6000');
  await p.locator('#budgetPace.over').waitFor();
  const over = await text(p, '#budgetPace');
  assert.match(over, /You're over your limit/);
  assert.match(over, /spent 105% of your budget, and 27 of the 31 days of December are still left/);
  assert.match(over, /Over the limit by 500 SAR/);
  assert.match(over, /hold off on new spending/);
  await close(p);
});

test('BUD-11 scrolling a budget with a long name: no empty gap under the title on the way down or back up, and spent, left and the bar stay in sight', async () => {
  const p = await person('Samir Haddad');
  await p.clock.setFixedTime(new Date(2026, 11, 23, 9));   // 23 December: 74% is normal
  await p.reload(); await p.locator('#main').waitFor();
  await newBudget(p, 'Captain Amer (Quran + Swimming) and the summer club for the children', { limit: '3600', currency: 'SAR' });
  for (const [n, a] of [['Swimming','900'], ['Quran','800'], ['Club','400'], ['Bus','200'], ['Shoes','150'], ['Snacks','100'], ['Books','100'], ['Gift','50']]) await spend(p, n, a);
  // 75% spent late in the month is on track: the bar is green like the note under it
  await p.locator('#budgetPct', { hasText: '75% spent' }).waitFor();
  assert.match(await text(p, '#budgetPace'), /on track/);
  assert.equal(await p.locator('.bc-bar i').evaluate(b => getComputedStyle(b).backgroundColor), 'rgb(22, 163, 74)');
  await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await sleep(300);
  assert.equal(await p.locator('#budgetPin').isVisible(), false);
  const top0 = await p.evaluate(() => document.querySelector('#main .budget-card').getBoundingClientRect().top + scrollY);
  const at = () => p.evaluate(() => {
    const h = document.querySelector('header').getBoundingClientRect(), bar = document.querySelector('.toolbar.topbar').getBoundingClientRect(), c = document.querySelector('#main .budget-card').getBoundingClientRect(), l = document.querySelector('#main .bc-limit').getBoundingClientRect();
    return { y: scrollY, gap: c.top - Math.max(h.bottom, bar.bottom), card: c.top + scrollY, gone: l.bottom <= h.bottom, slim: document.body.classList.contains('slim'), pin: !document.getElementById('budgetPin').classList.contains('hidden') };
  });
  let sawSlim = false, sawPin = false;
  for (const dy of [...Array(30).fill(20), ...Array(30).fill(-20)]){
    await p.mouse.move(200, 400); await p.mouse.wheel(0, dy); await sleep(60);
    const s = await at();
    assert.ok(s.gap <= 30, `an empty gap under the title: ${JSON.stringify(s)}`);
    assert.ok(Math.abs(s.card - top0) < 1, `the page jumped: ${JSON.stringify(s)}`);
    if (s.gone) assert.ok(s.pin, `the totals are out of sight: ${JSON.stringify(s)}`);
    sawSlim ||= s.slim; sawPin ||= s.pin;
    if (s.pin) assert.match(await text(p, '#budgetPin'), /2,700 SAR[\s\S]*900 SAR/);
  }
  assert.ok(sawSlim && sawPin);
  await sleep(200);
  assert.equal(await p.locator('body.slim').count(), 0);
  assert.equal(await p.locator('#budgetPin').isVisible(), false);
  await close(p);
});

test('BUD-02 starting a new month keeps the amounts in History with their total', async () => {
  const p = await person('Majed Aziz');
  await newBudget(p, 'December', { limit: '1000' });
  await spend(p, 'Rent', '600'); await spend(p, 'Groceries', '250.25');
  await p.locator('#summary', { hasText: '149.75 left of 1,000' }).waitFor();
  await p.click('#newMonthBtn'); await p.click('#newMonthYes');
  await p.locator('#summary', { hasText: '1,000 left of 1,000' }).waitFor();
  assert.equal(await p.locator('#main .item.entry').count(), 0);
  await p.click('#mHist');
  const card = p.locator('#main details.period').first(); await card.waitFor();
  assert.match(await text(p, '#main details.period summary'), /850\.25 \/ 1,000/);
  assert.match(await text(p, '#main details.period summary'), /2 amounts/);
  await p.reload(); await switchList(p, 'December'); await p.click('#mHist');
  await p.locator('#main details.period').first().waitFor();
  await close(p);
});

test('BUD-12 starting a new month before this one ends moves the budget to the next month', async () => {
  const p = await person('Yasser Omar');
  await p.clock.setFixedTime(new Date(2026, 11, 26, 21));
  await p.reload(); await p.locator('#main').waitFor();
  await newBudget(p, 'Courses', { limit: '3600', currency: 'SAR' });
  await spend(p, 'Swimming', '900');
  assert.equal(await text(p, '#budgetDays'), '🗓️ 6 days left in December');
  await p.click('#newMonthBtn');
  // December and January to choose from, with January picked
  assert.deepEqual(await p.locator('.nm-months .seg-b').allInnerTexts(), ['December', 'January']);
  assert.equal(await text(p, '.nm-months .seg-b.on'), 'January');
  await p.click('#newMonthYes');
  await p.locator('#summary', { hasText: '3,600 SAR left' }).waitFor();
  const early = async () => {
    assert.equal(await text(p, '#budgetDays'), '🗓️ 37 days left until the end of January');
    const note = await text(p, '#budgetPace');
    assert.match(note, /spent 0% of your budget\. 37 days left until the end of January\./);
    assert.match(note, /Normal spending by today: 97\.30 SAR \(3%\)/);
    assert.doesNotMatch(note, /December/);
  };
  await early();
  await sleep(800); await p.reload(); await switchList(p, 'Courses'); await p.locator('#budgetDays').waitFor(); await early();
  // once January begins its days are counted as usual
  await p.clock.setFixedTime(new Date(2027, 0, 2, 9)); await p.reload(); await switchList(p, 'Courses');
  await p.locator('#budgetDays', { hasText: '30 days left in January' }).waitFor();
  // starting this month again instead of the next
  await spend(p, 'Quran', '100');
  await p.click('#newMonthBtn'); assert.equal(await text(p, '.nm-months .seg-b.on'), 'February');
  await p.click('.nm-months .seg-b[data-month="2027-01"]'); await p.click('#newMonthYes');
  await p.locator('#budgetPace', { hasText: '30 of the 31 days of January' }).waitFor();
  await close(p);
});

test('BUD-13 a budget stays on its month once it is over, with how it ended and a button that starts the next', async () => {
  const owner = await person('Fahad Nasser'), viewer = await person('Lina Nasser');
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth() + 1, 1, 9), name = d => d.toLocaleDateString('en-GB', { month: 'long' });
  await newBudget(owner, 'Home spending', { limit: '10000', currency: 'SAR' });
  await share(owner, viewer.email, { role: 'view' }); await closeShare(owner);
  await spend(owner, 'Rent', '9455');
  await owner.locator('#budgetDays', { hasText: name(now) }).waitFor();
  await sleep(800);
  // the 1st of the next month: still the old month, finished
  await owner.clock.setFixedTime(next); await owner.reload(); await switchList(owner, 'Home spending');
  await owner.locator('#budgetEnded').waitFor();
  const note = await text(owner, '#budgetEnded');
  assert.ok(note.includes(`${name(now)} is over`), note);
  assert.match(note, /spent 95% of your budget and finished with 545 SAR left/);
  assert.equal(await owner.locator('#budgetPace, #budgetDays').count(), 0);
  assert.ok((await owner.locator('.budget-card').getAttribute('class')).includes('lvl-ok'));
  assert.equal(await owner.locator('#main .item.entry').count(), 1);
  // someone who can only view sees how it ended, without the button
  await viewer.clock.setFixedTime(next); await viewer.reload(); await openShared(viewer, 'Fahad', 'Home spending');
  await viewer.locator('#budgetEnded').waitFor(); assert.equal(await viewer.locator('#newMonthBtn').count(), 0);
  // one button starts the next month
  assert.equal(await text(owner, '#newMonthBtn b'), `Start ${name(next)}`);
  await owner.click('#newMonthBtn'); assert.equal(await text(owner, '.nm-months .seg-b.on'), name(next));
  await owner.click('#newMonthYes');
  await owner.locator('#budgetDays', { hasText: `days left in ${name(next)}` }).waitFor();
  assert.equal(await owner.locator('#budgetEnded').count(), 0);
  await owner.click('#mHist'); await owner.locator('#main details.period', { hasText: '9,455' }).waitFor();
  await close(owner, viewer);
});

test('BUD-14 when a month is over: move it to History without a new month, or archive the budget; an editor cannot archive', async () => {
  const owner = await person('Salem Nasser', { list: 'Groceries' }), editor = await person('Dana Nasser');
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth() + 1, 1, 9), name = d => d.toLocaleDateString('en-GB', { month: 'long' });
  const open = async () => { await owner.reload(); await switchList(owner, 'Courses'); };
  await newBudget(owner, 'Courses', { limit: '3600', currency: 'SAR' });
  await share(owner, editor.email, { role: 'edit' }); await closeShare(owner);
  await spend(owner, 'Swimming', '900'); await sleep(800);
  await owner.clock.setFixedTime(next); await editor.clock.setFixedTime(next);
  await open(); await owner.locator('#budgetEnded', { hasText: 'Nothing moves until you choose' }).waitFor();
  assert.deepEqual(await owner.locator('.bc-choice b').allInnerTexts(), [`Start ${name(next)}`, 'Move to History', 'Archive the budget']);
  await editor.reload(); await openShared(editor, 'Salem', 'Courses'); await editor.locator('#restBtn').waitFor();
  assert.equal(await editor.locator('#endArchiveBtn').count(), 0);
  // archived and restored: nothing changed in it
  await owner.click('#endArchiveBtn'); await owner.locator('#status', { hasText: 'archived' }).waitFor();
  await owner.locator('.home-filter .chip[data-filter="archived"]').click(); await owner.locator('.home-row.archived .home-open').click();
  await owner.locator('#budgetEnded').waitFor(); assert.equal(await owner.locator('.bc-choice').count(), 0);
  assert.equal(await owner.locator('#main .item.entry').count(), 1);
  await owner.click('#archivedRestore'); await owner.locator('#restBtn').waitFor();
  // cancel moves nothing
  await owner.click('#restBtn'); assert.equal(await owner.locator('.nm-months').count(), 0);
  await owner.locator('.budget-confirm .btn', { hasText: 'Cancel' }).click(); assert.equal(await owner.locator('#main .item.entry').count(), 1);
  await owner.click('#restBtn'); await owner.click('#newMonthYes');
  const resting = async p => { await p.locator('#budgetResting', { hasText: 'No month is running' }).waitFor(); assert.equal(await p.locator('#budgetPace, #budgetDays, #budgetEnded, #main .item.entry').count(), 0); };
  await resting(owner); await resting(editor); await sleep(800); await open(); await resting(owner);
  await owner.click('#mHist'); await owner.locator('#main details.period', { hasText: '900' }).waitFor(); await owner.click('#mPlan');
  // the month starts from the button
  await owner.click('#newMonthBtn'); await owner.locator('#budgetDays', { hasText: `days left in ${name(next)}` }).waitFor();
  await sleep(800); await open(); await owner.locator('#budgetDays', { hasText: `days left in ${name(next)}` }).waitFor();
  assert.equal(await owner.locator('#budgetResting').count(), 0);
  await close(owner, editor);
});

test('BUD-07 categories with a pie chart, a category picked while adding, and export to Excel; no "who paid" in a budget', async () => {
  const owner = await person('Maha Saleh'), sami = await person('Sami Saleh');
  await newBudget(owner, 'Home costs', { currency: 'SAR' });
  await share(owner, sami.email, { role: 'edit' }); await closeShare(owner);
  await spend(owner, 'Groceries at the supermarket', '300'); await spend(owner, 'Electricity bill', '200'); await spend(owner, 'Cinema', '100');
  // categories are guessed from the name, and shown on each entry
  assert.match(await entry(owner, 'Electricity').innerText(), /💡/);
  await owner.locator('#budgetCats .cl-row').nth(2).waitFor();
  assert.deepEqual(await owner.locator('#budgetCats .cl-row').evaluateAll(rs => rs.map(r => r.dataset.cat)), ['b_food', 'b_bills', 'b_fun']);
  assert.match(await text(owner, '#budgetCats'), /Groceries\s*300 SAR\s*50%[\s\S]*Bills\s*200 SAR\s*33.3%[\s\S]*Fun\s*100 SAR\s*16.7%/);
  assert.equal(await owner.locator('#budgetCats svg circle').count(), 3);
  // the total sits inside the ring: amount and currency on their own lines
  assert.match(await text(owner, '#budgetCats .donut-mid'), /Total\s*600\s*SAR/);
  // the category button shows under the add box while adding, with the guess for what is typed
  await owner.click('#addInput'); await owner.fill('#addInput', 'Coffee');
  assert.match(await text(owner, '#catAutoChip'), /Auto\s*· ☕ Coffee & snacks/);
  await owner.fill('#addInput', '');
  // the picked one is used instead of the guess
  await owner.click('#catBtn'); await owner.fill('#catSearch', 'school'); await owner.click('#catSheet .cat-tile[data-cat="b_kids"]');
  assert.match(await text(owner, '#catPick .chip.on'), /Kids & school/);
  await spend(owner, 'Something odd', '50');
  assert.match(await entry(owner, 'Something odd').innerText(), /🎒/);
  await owner.locator('#budgetCats .cl-row[data-cat="b_kids"]').waitFor();
  // after adding, the picker goes back to Auto
  assert.match(await text(owner, '#catPick .chip.on'), /Auto/);
  // change a category in the edit sheet; a budget has no "Paid by" and no "Who paid" card
  await entry(owner, 'Cinema').locator('.body').click();
  await owner.locator('#eCats').waitFor();
  assert.equal(await owner.locator('#ePaidBox').isVisible(), false);
  await owner.click('#eCatBtn'); await owner.click('#catShowAll'); await owner.click('#catSheet .cat-tile[data-cat="b_dining"]');
  assert.match(await text(owner, '#eCatBtn'), /Eating out/);
  await owner.click('#eSave');
  await owner.locator('#budgetCats .cl-row[data-cat="b_dining"]').waitFor();
  await sleep(800);
  assert.equal(await owner.locator('#budgetPaid').count(), 0);
  assert.equal(await owner.locator('#paidPick').isVisible(), false);
  // the Excel file
  const [dl] = await Promise.all([owner.waitForEvent('download'), owner.click('#exportBtn')]);
  assert.match(dl.suggestedFilename(), /^Home costs \d{4}-\d{2}-\d{2}\.xlsx$/);
  const fs = await import('node:fs'); const buf = fs.readFileSync(await dl.path());
  assert.equal(buf.subarray(0, 2).toString(), 'PK');
  const xml = buf.toString('latin1');
  for (const w of ['Electricity bill', 'Eating out', 'Amount (SAR)']) assert.ok(xml.includes(w), w);
  assert.ok(!xml.includes('Paid by'), 'no Paid by column in a budget');
  await close(owner, sami);
});

async function newSplit(p, name, { currency = '' } = {}){
  await openNew(p); await p.click('#newSplitBtn');
  assert.equal(await p.locator('#lLimit').count(), 0);
  await p.fill('#lName', name); if (currency) await p.fill('#lCurrency', currency);
  await p.click('#lSave'); await p.locator('#addExpenseBtn').waitFor();
}
// "+ Add expense": what for, how much, and (when shared) who paid and who it's split between
async function addExpense(p, name, amount, { paidBy = null, leaveOut = [], save = true } = {}){
  await p.click('#addExpenseBtn'); await p.locator('#expSheet:not(.hidden)').waitFor();
  await p.fill('#expName', name); await p.fill('#expAmount', amount);
  if (paidBy) await p.locator('#expPaid .chip', { hasText: paidBy }).click();
  for (const n of leaveOut) await p.locator('#expFor .ef-row', { hasText: n }).click();
  if (save){ await p.click('#expSave'); await p.locator('#expSheet.hidden').waitFor({ state: 'attached' }); await sleep(150); }
}
const expense = (p, name) => p.locator('#splitExpenses .sx-row').filter({ hasText: name }).first();
test('SPLIT-01 split costs: the answer on top, add an expense with a form, who owes what, start a new split', async () => {
  const owner = await person('Nora Aziz'), amr = await person('Amr Aziz');
  await newSplit(owner, 'Trip to Abha', { currency: 'SAR' });
  // alone: a card says to share it; nothing added yet, so no totals
  await owner.locator('#splitHint', { hasText: 'Split with whom?' }).waitFor();
  assert.equal(await owner.locator('#splitHero').count(), 0);
  assert.match(await text(owner, '#main .empty'), /No expenses yet/);
  // no add bar for split costs: a "+ Add expense" button instead
  assert.equal(await owner.locator('#addbar.hidden').count(), 1);
  await share(owner, amr.email, { role: 'edit' }); await closeShare(owner);
  await owner.reload(); await switchList(owner, 'Trip to Abha');
  // the form: You paid and everyone in by default, each person's part shown
  await owner.click('#addExpenseBtn'); await owner.locator('#expSheet:not(.hidden) #expPaid .chip.on', { hasText: 'You' }).waitFor();
  await owner.fill('#expName', 'Hotel'); await owner.fill('#expAmount', '600');
  assert.equal(await owner.locator('#expFor .ef-row.on').count(), 2);
  await owner.locator('#expFor .ef-row.on .ef-part', { hasText: '300 SAR' }).first().waitFor();
  await owner.click('#expSave');
  await addExpense(owner, 'Dinner', '200', { paidBy: 'Amr Aziz' });
  await expense(owner, 'Dinner').locator('.sx-desc', { hasText: 'Amr paid · split 2 ways · your share 100 SAR' }).waitFor();
  assert.match(await expense(owner, 'Hotel').innerText(), /You paid · split 2 ways · your share 300 SAR/);
  // 800 between two: 400 each; Nora paid 600, so she gets back 200
  await owner.locator('#splitHero.get', { hasText: 'You get back 200 SAR' }).waitFor();
  assert.match(await text(owner, '#splitHero'), /Spent together: 800 SAR · Your share: 400 SAR/);
  assert.match(await text(owner, '#summary'), /2 expenses · 800 SAR spent together/);
  await owner.locator('#splitWho .sw-row', { hasText: 'Amr Aziz' }).locator('.sw-line', { hasText: 'owes you 200 SAR' }).waitFor();
  // no budget leftovers: no limit, month, chart, category chips or count switch
  assert.equal(await owner.locator('#budgetPace, #budgetDays, #setLimitBtn, #budgetCats, #catFilter, .cnt-sw').count(), 0);
  // the other person sees it from their side
  await amr.reload(); await openShared(amr, 'Nora', 'Trip to Abha');
  await amr.locator('#splitHero.owe', { hasText: 'You owe 200 SAR' }).waitFor({ timeout: 15000 });
  await amr.locator('#splitWho .sw-row', { hasText: 'Nora Aziz' }).locator('.sw-line', { hasText: 'you owe 200 SAR' }).waitFor();
  // tap an expense to change it: Amr paid the hotel too, so Nora now owes 400
  await expense(owner, 'Hotel').click();
  await owner.locator('#expSheet:not(.hidden) #expTitle', { hasText: 'Edit expense' }).waitFor();
  assert.equal(await owner.inputValue('#expAmount'), '600');
  await owner.locator('#expPaid .chip', { hasText: 'Amr Aziz' }).click(); await owner.click('#expSave');
  await owner.locator('#splitHero.owe', { hasText: 'You owe 400 SAR' }).waitFor();
  // a new split: these go to History and it starts again
  await owner.click('#newMonthBtn'); await owner.locator('.budget-confirm', { hasText: 'Start a new split?' }).waitFor();
  await owner.click('#newMonthYes');
  await owner.locator('#main .empty').waitFor();
  await owner.click('#mHist'); await owner.locator('#main .trip.period').first().waitFor();
  // My pocket lists it under Split costs
  await owner.click('#homeBtn');
  await owner.locator('.home-filter .chip[data-filter="split"]').waitFor();
  await close(owner, amr);
});

test('SPLIT-02 split costs everywhere in My pocket: the subtitle, its own section and chip in all six layouts, search inside, archive and restore', async () => {
  const p = await person('Hala Mansour', { list: 'Groceries' });
  await newNotebook(p, 'Ideas');
  await newBudget(p, 'December');
  await newSplit(p, 'Trip to Abha');
  await addExpense(p, 'Hotel', '600');
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  assert.equal(await text(p, '.home-sub'), 'Your lists, notebooks, budgets and more');
  assert.match(await p.locator('.home-filter .chip[data-filter="split"]').innerText(), /Split costs\s*1/);
  const kinds = async () => p.locator('.home-label').evaluateAll(ls => ls.map(l => [...l.classList].find(c => c.startsWith('k-'))));
  // every layout shows a Split costs section after Budgets, with its own teal dot
  for (const lay of ['rows', 'compact', 'grid', 'cards', 'shelves']){
    await p.click('#homeViewBtn'); await p.click(`.vw-lay[data-layout="${lay}"]`); await p.click('#viewDone');
    await p.locator(`.home-row.lay-${lay}.k-split`, { hasText: 'Trip to Abha' }).waitFor();
    assert.deepEqual(await kinds(), ['k-list', 'k-notes', 'k-budget', 'k-split'], lay);
    assert.match(await text(p, '.home-label.k-split'), /Split costs\s*1/);
  }
  assert.equal(await p.locator('.home-label.k-split').evaluate(l => getComputedStyle(l, '::before').backgroundColor), 'rgb(13, 148, 136)');
  // shelves: + New at the end of the Split costs shelf makes split costs
  await p.click('.home-shelf[data-k="split"] .home-shelf-new');
  await p.locator('#listSheet', { hasText: 'New split costs' }).waitFor();
  assert.equal(await p.locator('#lLimit').count(), 0);
  await p.keyboard.press('Escape'); await p.locator('#listSheet').waitFor({ state: 'detached' }).catch(() => {});
  // recent: tagged Split costs, with the amount paid
  await p.click('#homeViewBtn'); await p.click('.vw-lay[data-layout="recent"]'); await p.click('#viewDone');
  assert.match(await text(p, '.home-row.k-split'), /Split costs\s*1 expense · 600 spent together/);
  await p.click('#homeViewBtn'); await p.click('#viewReset'); await p.click('#viewDone');
  // the chip shows only split costs; search finds one by what's inside
  await p.click('.home-filter .chip[data-filter="split"]');
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Trip to Abha']);
  await p.click('.home-filter .chip[data-filter="all"]');
  await p.fill('#homeSearch', 'hotel');
  await p.locator('.home-row.k-split', { hasText: /Hotel/ }).waitFor({ timeout: 40000 });
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Trip to Abha']);
  await p.fill('#homeSearch', '');
  // archive from ⋯ and restore from Archived
  await p.locator('.home-row.k-split .home-edit').click(); await p.click('#lArchive');
  await p.locator('#status', { hasText: /Trip to Abha.*archived/ }).waitFor();
  assert.equal(await p.locator('.home-filter .chip[data-filter="split"]').count(), 0);
  await p.click('.home-filter .chip[data-filter="archived"]');
  await p.locator('.home-row.archived', { hasText: 'Trip to Abha' }).locator('.home-restore').click();
  await p.locator('#status', { hasText: /Trip to Abha.*back in My pocket/ }).waitFor();
  await p.locator('.home-filter .chip[data-filter="split"]').waitFor();
  await close(p);
});

test('SPLIT-03 shared split costs: the share box has a Split costs group, the bell says split costs, and they show under Shared with you', async () => {
  const nora = await person('Nora Khalil', { list: 'Groceries' }), amr = await person('Amr Khalil', { list: 'Mine' });
  await newSplit(nora, 'Flat rent');
  await nora.click('#shareBtn');
  assert.match(await text(nora, '#shareSheet'), /Choose who can open your things, and what they can do/);
  await nora.click('#shareNewBtn');
  assert.match(await text(nora, '#sharePick'), /Lists[\s\S]*Groceries[\s\S]*Split costs[\s\S]*Flat rent/);
  await closeShare(nora);
  await share(nora, amr.email, { role: 'edit', open: ['Flat rent'] }); await closeShare(nora);
  await amr.locator('#bellBtn .bell-n').waitFor({ timeout: 15000 });
  await amr.click('#bellBtn');
  await amr.locator('#inboxSheet .n-row', { hasText: 'Nora Khalil shared the split costs 🤝 Flat rent with you' }).waitFor();
  await amr.click('#inboxClose');
  await amr.reload(); await amr.locator('body.home').waitFor();
  await amr.locator('.home-row.shared.k-split', { hasText: 'Flat rent' }).waitFor({ timeout: 15000 });
  assert.match(await text(amr, '.home-row.shared.k-split'), /Nothing paid yet/);
  await close(nora, amr);
});

test('SPLIT-04 Arabic: My pocket names split costs, and help has its own Split costs area', async () => {
  const p = await person('ليلى سعد', { lang: 'ar' });
  await newSplit(p, 'رحلة أبها');
  await p.click('#homeBtn'); await p.locator('body.home').waitFor();
  assert.equal(await text(p, '.home-sub'), 'قوائمك ودفاترك وميزانياتك والمزيد');
  assert.match(await text(p, '.home-label.k-split'), /تقسيم المصاريف/);
  await p.click('#helpBtn');
  await p.locator('.help-area-h[data-area="split"]').waitFor();
  await p.click('.help-area-h[data-area="split"]');
  assert.deepEqual(await p.locator('.help-area.open .help-q').evaluateAll(b => b.map(x => x.dataset.topic)), ['split', 'split-between', 'split-payment', 'split-paid', 'split-settle']);
  await p.click('.help-area.open .help-q[data-topic="split-settle"]');
  await p.locator('.help-msg.bot').last().filter({ hasText: /ابدأ تقسيمًا جديدًا/ }).waitFor();
  await close(p);
});

test('SPLIT-05 split costs: split an expense between only some people, settle up with one person, record a payment', async () => {
  const nora = await person('Nora Saleh'), amr = await person('Amr Saleh'), sara = await person('Sara Saleh');
  await newSplit(nora, 'Weekend away', { currency: 'SAR' });
  await share(nora, amr.email, { role: 'edit' }); await closeShare(nora);
  await share(nora, sara.email, { role: 'edit' }); await closeShare(nora);
  await nora.reload(); await switchList(nora, 'Weekend away');
  await addExpense(nora, 'Hotel', '300');
  // leave Sara out of the wine: the form shows 30 each for the two left, and a dash for Sara
  await addExpense(nora, 'Wine', '60', { leaveOut: ['Sara Saleh'], save: false });
  await nora.locator('#expFor .ef-row:not(.on)', { hasText: 'Sara Saleh' }).locator('.ef-part', { hasText: '—' }).waitFor();
  assert.equal(await nora.locator('#expFor .ef-row.on .ef-part', { hasText: '30 SAR' }).count(), 2);
  // the last person can't be left out
  await nora.locator('#expFor .ef-row', { hasText: 'Amr Saleh' }).click();
  await nora.locator('#expFor .ef-row', { hasText: 'You' }).click();
  assert.equal(await nora.locator('#expFor .ef-row.on').count(), 1);
  await nora.locator('#expFor .ef-row', { hasText: 'Amr Saleh' }).click();
  await nora.click('#expSave');
  await expense(nora, 'Wine').locator('.sx-desc', { hasText: 'You paid · You and Amr · your share 30 SAR' }).waitFor();
  // Nora 100+30, Amr 100+30, Sara 100: Nora paid 360, so she gets back 230
  await nora.locator('#splitHero', { hasText: 'You get back 230 SAR' }).waitFor();
  assert.match(await text(nora, '#splitHero'), /Your share: 130 SAR/);
  await nora.locator('#splitWho .sw-row', { hasText: 'Amr Saleh' }).locator('.sw-line', { hasText: 'owes you 130 SAR' }).waitFor();
  await nora.locator('#splitWho .sw-row', { hasText: 'Sara Saleh' }).locator('.sw-line', { hasText: 'owes you 100 SAR' }).waitFor();
  // Settle with Amr: only the amount to check, who pays whom said in words
  await nora.locator('#splitWho .sw-row', { hasText: 'Amr Saleh' }).locator('.sw-settle').click();
  await nora.locator('#paySheet:not(.hidden) #payTitle', { hasText: 'Settle up with Amr' }).waitFor();
  assert.match(await text(nora, '#payIntroP'), /Amr Saleh owes you 130 SAR/);
  assert.equal(await nora.locator('#paySheet .pay-flow:visible').count(), 0);
  assert.equal(await nora.inputValue('#payAmount'), '130');
  assert.equal(await text(nora, '#paySummary'), 'Amr Saleh pays you 130 SAR');
  assert.equal(await text(nora, '#paySave'), 'Record payment');
  await nora.click('#paySave');
  await expense(nora, 'Amr Saleh paid you').waitFor();
  // a payment isn't spending: the total stays, Amr is square, only Sara is left
  assert.match(await text(nora, '#splitHero'), /Spent together: 360 SAR/);
  await nora.locator('#splitWho .sw-row', { hasText: 'Amr Saleh' }).locator('.sw-line', { hasText: 'all square' }).waitFor();
  assert.equal(await nora.locator('#splitWho .sw-settle').count(), 1);
  // a payment by hand: the full form with From and To; nobody under To yet, so it asks
  await nora.click('#payBtn'); await nora.locator('#paySheet:not(.hidden) .pay-flow').waitFor();
  assert.match(await text(nora, '#payTitle'), /Record a payment/);
  await nora.locator('#payFrom .chip', { hasText: 'Sara Saleh' }).click();
  await nora.fill('#payAmount', '40'); await nora.click('#paySave');
  await nora.locator('#status', { hasText: 'Pick two different people' }).waitFor();
  await nora.locator('#payTo .chip', { hasText: 'Me' }).click(); await nora.click('#paySave');
  await nora.locator('#splitWho .sw-row', { hasText: 'Sara Saleh' }).locator('.sw-line', { hasText: 'owes you 60 SAR' }).waitFor();
  // tapping a payment changes it: 100 evens everyone out
  await expense(nora, 'Sara Saleh paid you').click();
  await nora.locator('#paySheet:not(.hidden) #payTitle', { hasText: 'Edit payment' }).waitFor();
  await nora.fill('#payAmount', '100'); await nora.click('#paySave');
  await nora.locator('#splitHero.even', { hasText: 'You’re all square' }).or(nora.locator('#splitHero.even', { hasText: "You're all square" })).waitFor();
  await nora.locator('#splitWho .sw-done', { hasText: 'Everyone is square' }).waitFor();
  // the others see it from their side
  await amr.reload(); await openShared(amr, 'Nora', 'Weekend away');
  await expense(amr, 'You paid Nora Saleh').waitFor({ timeout: 15000 });
  // the edit form: put Sara back in, so the wine is shared by all three again (now Amr gets 10 back from Sara)
  await expense(amr, 'Wine').click();
  await amr.locator('#expSheet:not(.hidden) #expFor .ef-row:not(.on)', { hasText: 'Sara Saleh' }).click();
  await amr.locator('#expFor .ef-row.on .ef-part', { hasText: '20 SAR' }).first().waitFor();
  await amr.click('#expSave');
  await expense(amr, 'Wine').locator('.sx-desc', { hasText: 'split 3 ways' }).waitFor();
  await amr.locator('#splitHero', { hasText: 'You get back 10 SAR' }).waitFor();
  await close(nora, amr, sara);
});

test('SPLIT-06 Arabic: the answer on top, the expense form and settling up read right to left', async () => {
  const p = await person('ليلى سعد', { lang: 'ar' }), q = await person('هند سعد', { lang: 'ar' });
  await newSplit(p, 'سكن');
  await share(p, q.email, { role: 'edit' }); await closeShare(p);
  await p.reload(); await switchList(p, 'سكن');
  await p.click('#addExpenseBtn'); await p.locator('#expSheet:not(.hidden) #expTitle', { hasText: 'إضافة مصروف' }).waitFor();
  await p.locator('#expPaid .chip.on', { hasText: 'أنت' }).waitFor();
  await p.fill('#expName', 'إيجار'); await p.fill('#expAmount', '1000'); await p.click('#expSave');
  await p.locator('#splitHero', { hasText: 'يُرجَع لك 500' }).waitFor();
  await expense(p, 'إيجار').locator('.sx-desc', { hasText: 'أنت دفعت · مقسوم على 2 · حصتك 500' }).waitFor();
  await p.locator('#splitWho .sw-settle', { hasText: 'تسوية' }).click();
  await p.locator('#payTitle', { hasText: 'التسوية مع هند' }).waitFor();
  await p.click('#paySave');
  await expense(p, 'هند سعد دفع لك').waitFor();
  await p.locator('#splitHero', { hasText: 'حسابك مُسوّى' }).waitFor();
  await close(p, q);
});

test('BUD-03 a shared budget: an editor adds an amount, the owner sees the new total and is told; a viewer cannot add', async () => {
  const owner = await person('Rana Haddad'), editor = await person('Fadi Haddad'), viewer = await person('Lina Haddad');
  await newBudget(owner, 'House');
  await share(owner, editor.email, { role: 'edit' }); await closeShare(owner);
  await share(owner, viewer.email, { role: 'view', open: ['House'] }); await closeShare(owner);
  assert.equal(await owner.locator('#setLimitBtn').isVisible(), true);
  await editor.reload(); await openShared(editor, 'Rana', 'House');
  await editor.locator('#addAmount:not(.hidden)').waitFor();
  await spend(editor, 'Water bill', '85');
  await owner.locator('#summary', { hasText: '1 amount · 85 spent' }).waitFor({ timeout: 15000 });
  await owner.click('#bellBtn');
  await owner.locator('#inboxSheet .n-row', { hasText: 'Fadi Haddad added Water bill (85) to 💰 House' }).waitFor({ timeout: 15000 });
  await viewer.reload(); await openShared(viewer, 'Rana', 'House');
  await viewer.locator('#main .item.entry', { hasText: 'Water bill' }).waitFor();
  assert.equal(await viewer.locator('#addbar').isVisible(), false);
  assert.equal(await viewer.locator('#newMonthBtn').count(), 0);
  await close(owner, editor, viewer);
});

test('SCROLL-01 with a pop-up open the page behind it does not scroll; the pop-up itself still does', async () => {
  const p = await person('Hala Nasser', { list: 'Big shop' });
  await addItems(p, [...'ABCDEFGHIJKLMNOPQRSTUVWX'].map(c => 'Thing ' + c));
  await p.evaluate(() => scrollTo(0, 400)); await sleep(200);
  assert.ok(await p.evaluate(() => scrollY) > 100, 'the page should be long enough to scroll');
  // headless Chromium does not scroll on touch, so for touch we check what an iPhone would be told:
  // a finger drag on the dim backdrop is cancelled, a drag on a pop-up that can still scroll is not
  const cdp = await p.context().newCDPSession(p);
  await p.evaluate(() => document.addEventListener('touchmove', e => { window.lastDragCancelled = e.defaultPrevented; }));
  const drag = async (x, y, dy) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * i / 5 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return p.evaluate(() => window.lastDragCancelled);
  };
  const wheel = async (x, y, dy) => { await p.mouse.move(x, y); await p.mouse.wheel(0, dy); await sleep(400); };
  const scrollY = () => p.evaluate(() => window.scrollY);
  // the account menu, the list settings sheet and the All lists sheet all hold the page still
  for (const [open, sheet, shut] of [
    ['#userBtn', '#userSheet', '#userSheet .u-close'],
    ['#editListBtn', '#listSheet', null],
    ['#listSearchBtn', '#listPicker', '#listPicker .sheet-x'],
  ]){
    await p.click(open); await p.locator(sheet).waitFor();
    await p.waitForFunction(() => document.documentElement.classList.contains('scroll-locked'));
    const y = await scrollY();   // (tapping a button may first bring it into view)
    await wheel(195, 30, -300);
    assert.equal(await scrollY(), y, sheet + ': the page behind moved');
    assert.equal(await drag(195, 30, 200), true, sheet + ': a drag on the backdrop should be cancelled');
    if (sheet === '#userSheet'){
      // on a small phone the menu is taller than the screen: it scrolls under the wheel and the finger, and the page stays put
      const size = p.viewportSize(); await p.setViewportSize({ width: size.width, height: 600 });
      const box = p.locator('#userSheet .box');
      assert.ok(await box.evaluate(b => b.scrollHeight > b.clientHeight + 1));
      await wheel(195, 400, 300);
      assert.ok(await box.evaluate(b => b.scrollTop) > 0, 'the menu itself should scroll');
      assert.equal(await scrollY(), y, 'scrolling the menu moved the page');
      assert.equal(await drag(195, 400, 150), false, 'a drag on the menu back up should scroll it');
      await sleep(800);   // let the drag's own scrolling settle first
      await box.evaluate(b => { b.scrollTop = 0; });
      assert.equal(await drag(195, 400, 150), true, 'at its top, pulling the menu down should not move the page');
      await p.setViewportSize(size);
    }
    if (shut) await p.click(shut); else await p.keyboard.press('Escape');
    await p.locator(sheet).waitFor({ state: 'hidden' });
    await p.waitForFunction(() => !document.documentElement.classList.contains('scroll-locked'));
    assert.equal(await scrollY(), y, sheet + ': the page should stay where it was');
  }
  // with nothing open the page scrolls again
  await p.evaluate(() => scrollTo(0, 300)); await sleep(200);
  await wheel(195, 400, -200);
  assert.ok(await scrollY() < 300);
  await close(p);
});

test('ARCH-01 the owner archives a list: it leaves My pocket, waits under Archived read-only, and comes back when restored', async () => {
  const p = await person('Rana Haddad', { list: 'Groceries' });
  await addItems(p, ['milk', 'bread']);
  await newList(p, 'Summer trip', 'packing');
  await addItems(p, ['sunscreen']);
  // archive the open list from its ✎ sheet: back to My pocket, where only Groceries is left
  await p.click('#editListBtn'); await p.click('#lArchive');
  await p.locator('body.home').waitFor();
  await p.locator('#status', { hasText: /Summer trip.*archived/ }).waitFor();
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Groceries']);
  const chip = p.locator('.home-filter .chip[data-filter="archived"]');
  assert.match(await chip.innerText(), /Archived\s*1/);
  // Archived is a tile like the others, the last one, with a dimmed background
  assert.equal(await p.locator('.home-filter .chip.tile').last().getAttribute('data-filter'), 'archived');
  const tileBg = f => p.locator(`.home-filter .chip[data-filter="${f}"]`).evaluate(e => getComputedStyle(e).backgroundColor);
  assert.notEqual(await tileBg('archived'), await tileBg('list'));
  await chip.click();
  await p.locator('.home-arch-hint').waitFor();
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Summer trip']);
  assert.match(await text(p, '.home-row.archived'), /Packing · Archived \d+ \w+/);
  // it opens read-only: archived note with Restore, no add box, items still there
  await p.locator('.home-row.archived .home-open').click();
  await p.locator('#archivedNote').waitFor();
  assert.equal(await p.locator('#addbar').isHidden(), true);
  await item(p, 'sunscreen').waitFor();
  assert.equal(await item(p, 'sunscreen').locator('.check').isDisabled(), true);
  assert.match(await text(p, '#listSearchBtn'), /Archived/);
  // the All lists sheet keeps it apart too
  await p.click('#listSearchBtn');
  assert.deepEqual(await p.locator('#listPicker .u-label').allTextContents(), ['Lists · 1', 'Archived · 1']);
  await p.click('#listPicker .sheet-x');
  // after a reload it is still archived
  await p.reload(); await p.locator('body.home').waitFor();
  assert.deepEqual(await p.locator('.home-row b').allTextContents(), ['Groceries']);
  await p.click('.home-filter .chip[data-filter="archived"]');
  // restore from the row: back in My pocket and editable
  await p.locator('.home-row.archived .home-restore').click();
  await p.locator('#status', { hasText: /Summer trip.*back in My pocket/ }).waitFor();
  await p.locator('.home-filter .chip[data-filter="archived"]').waitFor({ state: 'detached' });
  assert.deepEqual((await p.locator('.home-row b').allTextContents()).sort(), ['Groceries', 'Summer trip']);
  await p.locator('.home-row', { hasText: 'Summer trip' }).locator('.home-open').click();
  await p.locator('#addInput').waitFor();
  assert.equal(await p.locator('#archivedNote').count(), 0);
  await addItems(p, ['hat']);
  await item(p, 'hat').waitFor();
  await close(p);
});

test('ARCH-02 a shared list the owner archives leaves the other person\'s My pocket too and opens read-only from Archived', async () => {
  const owner = await person('Samir Nasser', { list: 'Party food' }), friend = await person('Lina Khoury', { list: 'Mine' });
  await addItems(owner, ['cake']);
  await share(owner, friend.email, { role: 'edit', open: ['Party food'] }); await closeShare(owner);
  await friend.reload(); await friend.locator('.home-label.k-shared').waitFor();
  await owner.click('#editListBtn'); await owner.click('#lArchive');
  await owner.locator('body.home').waitFor();
  // the friend is told, and the list moves to their Archived chip
  await sleep(1000); await friend.reload(); await friend.locator('body.home').waitFor();
  const chip = friend.locator('.home-filter .chip[data-filter="archived"]');
  await chip.waitFor({ timeout: 15000 });
  assert.equal(await friend.locator('.home-row.shared').count(), 0);
  await chip.click();
  const row = friend.locator('.home-row.shared.archived', { hasText: 'Party food' });
  await row.waitFor();
  assert.equal(await row.locator('.home-restore').count(), 0);   // only the owner restores
  await row.locator('.home-open').click();
  await friend.locator('#archivedNote', { hasText: /owner archived/ }).waitFor();
  assert.equal(await friend.locator('#archivedRestore').count(), 0);
  assert.equal(await friend.locator('#addbar').isHidden(), true);
  await item(friend, 'cake').waitFor();
  await close(owner, friend);
});

test('ARCH-03 Arabic: a notebook can be archived and restored from its sheet', async () => {
  const p = await person('هالة يوسف', { lang: 'ar' });
  await newNotebook(p, 'أفكار');
  await writeNote(p, 'فكرة', 'نص');
  await p.click('#editListBtn');
  assert.equal(await text(p, '#lArchive'), 'أرشفة');
  await p.click('#lArchive');
  await p.locator('body.home').waitFor();
  await p.click('.home-filter .chip[data-filter="archived"]');
  await p.locator('.home-row.archived .home-open').click();
  await p.locator('#archivedNote', { hasText: 'في الأرشيف' }).waitFor();
  assert.equal(await p.locator('#newNoteBtn:visible').count(), 0);
  await p.click('#editListBtn');
  assert.equal(await text(p, '#lArchive'), 'استعادة');
  await p.click('#lArchive');
  await p.locator('#archivedNote').waitFor({ state: 'detached' });
  await p.locator('#newNoteBtn').waitFor();
  await close(p);
});

test('DUE-01 list items have no due date or reminder: times are for the Reminders page', async () => {
  const p = await person('Lina Haddad');
  await newList(p, 'Jobs', 'todo');
  await addItems(p, ['pay rent']);
  await item(p, 'pay rent').locator('.body').click();
  await p.locator('#sheet:not(.hidden) #eName').waitFor();
  assert.equal(await p.locator('#eDueBox:visible, #eEveryBox:visible, #eUntilBox:visible').count(), 0);
  await p.click('#eCancel');
  assert.equal(await item(p, 'pay rent').locator('.due, .due-add').count(), 0);
  await close(p);
});

// ---- reminders (v126): one built-in Reminders page; + New > Reminder writes one straight away ----
// + New > Reminder: the Reminders page opens with the New reminder sheet; name filled in when given
async function newReminder(p, name){
  await openNew(p); await p.click('#newReminderBtn');
  await p.locator('#main.reminders').waitFor(); await p.locator('#sheet:not(.hidden) #eName').waitFor();
  if (name) await p.fill('#eName', name);
}
const local = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
const tomorrowAt = (h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, m, 0, 0); return d; };

test('REMIND-01 one built-in Reminders page: + New > Reminder writes one straight away, nothing to create first', async () => {
  const p = await person('Huda Saleh');
  await newReminder(p);
  assert.equal(await p.textContent('#eTitle'), 'New reminder');
  // nothing to search yet, so no search box (and no 🔍 button)
  assert.equal(await p.locator('#itemSearch').isVisible(), false); assert.equal(await p.locator('#searchBtn').count(), 0);
  assert.equal(await p.getAttribute('#itemSearch', 'placeholder'), 'Search your reminders…');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'eName');
  assert.equal(await p.locator('#eCatsBox:visible, #eQtyBox:visible, #ePhotoBox:visible, #eDel:visible').count(), 0);
  // the next whole hour is filled in
  assert.match(await p.inputValue('#eDue'), /T\d\d:00$/);
  // a name is needed
  await p.click('#eSave'); await p.locator('#sheet:not(.hidden)').waitFor();
  await p.fill('#eName', "Mum's birthday"); await p.fill('#eDue', local(tomorrowAt(9))); await p.click('#eSave');
  await item(p, 'birthday').locator('.due', { hasText: /Tomorrow 09:00/ }).waitFor();
  await p.locator('#main .r-group[data-sec="rLater"] .gh-nm', { hasText: 'Coming up' }).waitFor();
  // the calendar: a week strip with a dot on tomorrow; tapping it shows that day as a timeline
  const tmr = local(tomorrowAt(9)).slice(0, 10);
  await p.locator(`#rCal .rc-day.today.on`).waitFor();
  if (!await p.locator(`#rCal [data-day="${tmr}"]`).count()) await p.click('#rCalNext');   // today is the last day of the week
  await p.locator(`#rCal [data-day="${tmr}"].has`).waitFor();
  await p.click(`#rCal [data-day="${tmr}"]`);
  await p.locator('#main .r-dayg .r-tli', { hasText: 'birthday' }).locator('.r-time', { hasText: /9:00/ }).waitFor();
  assert.equal(await p.locator('#main .r-group[data-sec="rLater"]').count(), 0);
  // the whole month, then back to one week and to today
  await p.click('#rCalMonth'); await p.locator(`#rCal .rc-month .rc-cell.on.has[data-day="${tmr}"]`).waitFor();
  await p.click('#rCalMonth'); await p.locator('#rCal .rc-week').waitFor();
  await p.click('#rCalToday'); await p.locator('#rCal .rc-day.on.today').waitFor();
  await p.locator('#main .r-dayg .r-day-empty').waitFor();
  // the page is not a list: no list switcher, people row, tabs, created date or rename pencil; ‹ goes back
  assert.equal(await p.locator('#editListBtn:visible, #listSearchBtn:visible, #listbar:visible, header .mode:visible, #listCreated:visible').count(), 0);
  await p.locator('#pageBack:visible').waitFor();
  // the add bar on the page: what, then the same sheet; Cancel leaves nothing behind
  await p.fill('#addInput', 'Call grandma'); await p.press('#addInput', 'Enter');
  await p.locator('#sheet:not(.hidden) #eDue').waitFor();
  assert.equal(await p.inputValue('#eName'), 'Call grandma');
  await p.click('#eCancel'); await sleep(300);
  assert.equal(await p.locator('#main .item', { hasText: 'grandma' }).count(), 0);
  // saved with no time: under No time yet, with Set a time
  await p.fill('#addInput', 'Call grandma'); await p.press('#addInput', 'Enter');
  await p.locator('#sheet:not(.hidden)').waitFor(); await p.click('#eDueClear'); await p.click('#eSave');
  await p.locator('#main .r-group[data-sec="rNoTime"]').waitFor();
  await item(p, 'grandma').locator('.due-add', { hasText: 'Set a time' }).click();
  await p.locator('#sheet:not(.hidden) #eDue').waitFor();
  await p.click('#eCancel');
  // ticked: under Done
  await item(p, 'birthday').locator('.check').click();
  await p.locator('#main .r-group[data-sec="rDone"] .item', { hasText: 'birthday' }).waitFor();
  // tabs at the bottom: My pocket (no Reminders row among the lists), Reminders, Notifications
  await p.click('#tabHome'); await p.locator('body.home').waitFor();
  await p.locator('#tabHome.on').waitFor();
  assert.equal(await p.locator('.home-row, #remCard').count(), 0);
  assert.equal(await p.locator('.topbar #shareBtn, .topbar #remBtn').count(), 0);
  assert.equal(await p.locator('.topbar #bellBtn, #tabBar #shareBtn').count(), 2);   // the bell at the top, Sharing in the tabs
  await p.click('#remBtn'); await p.locator('body.rpage #main.reminders').waitFor(); await p.locator('#remBtn.on').waitFor();
  await p.click('#pageBack'); await p.locator('body.home').waitFor();
  await newReminder(p, 'Water the plants'); await p.click('#eSave');
  await item(p, 'plants').waitFor(); await item(p, 'grandma').waitFor();
  await p.click('#pageBack'); await p.locator('body.home').waitFor();
  // a to-do list: no Reminders section, and no Remind me again for its items
  await newList(p, 'Jobs', 'todo');
  await addItems(p, ['remind me to pay the rent']);
  assert.equal(await p.locator('#main .cat-rail .rail-btn', { hasText: 'Reminders' }).count(), 0);
  assert.equal(await item(p, 'rent').locator('.due-add').count(), 0);
  await item(p, 'rent').locator('.body').click(); await p.locator('#sheet:not(.hidden) #eName').waitFor();
  assert.equal(await p.locator('#eDueBox:visible, #eEveryBox:visible').count(), 0);
  await p.click('#eCancel');
  // the count on the tab touches the corner of the ⏰, in both directions (v173: it floated well to the side)
  await newReminder(p, 'Pay the driver'); await p.fill('#eDue', local(new Date(Date.now() - 120000))); await p.click('#eSave');
  await item(p, 'driver').waitFor(); await p.locator('#remBtn .tab-n').waitFor();
  for (const dir of ['ltr', 'rtl']){
    const g = await p.evaluate(d => { document.documentElement.dir = d; const r = s => document.querySelector(s).getBoundingClientRect(); return { n: r('#remBtn .tab-n'), i: r('#remBtn .tab-em') }; }, dir);
    const over = Math.min(g.n.right, g.i.right) - Math.max(g.n.left, g.i.left);
    assert.ok(over > 3 && over < g.i.width / 2, `${dir}: the count covers ${over}px of a ${g.i.width}px icon`);
    assert.ok(g.n.top < g.i.top + 4 && g.n.bottom > g.i.top, dir);
  }
  await close(p);
});

test('REMIND-02 a reminder can come again every so often, from a preset or any number of minutes, hours, days or weeks', async () => {
  const p = await person('Sami Nasser');
  await newReminder(p, 'Drink water');
  // nothing to repeat until there is a time
  await p.click('#eDueClear'); assert.equal(await p.locator('#eEveryBox:visible').count(), 0);
  await p.fill('#eDue', local(tomorrowAt(9)));
  await p.locator('#eEveryBox:visible').waitFor();
  assert.equal(await p.inputValue('#eEvery'), '0');
  await p.selectOption('#eEvery', '120'); await p.click('#eSave');
  await item(p, 'water').locator('.due', { hasText: /Tomorrow 09:00 · 🔁 Every 2 hours/ }).waitFor();
  // kept on the server, and shown again in the sheet
  await p.reload(); await p.locator('body.home').waitFor(); await p.click('#remBtn'); await p.locator('#main.reminders').waitFor();
  await item(p, 'water').locator('.due', { hasText: /Every 2 hours/ }).waitFor({ timeout: 10000 });
  await item(p, 'water').locator('.body').click();
  assert.equal(await p.inputValue('#eEvery'), '120');
  // Other…: any number of a unit
  await p.selectOption('#eEvery', 'custom'); await p.locator('#eEveryCustom:visible').waitFor();
  await p.fill('#eEveryN', '3'); await p.selectOption('#eEveryUnit', 'day'); await p.click('#eSave');
  await item(p, 'water').locator('.due', { hasText: /Every 3 days/ }).waitFor();
  await item(p, 'water').locator('.body').click();
  assert.equal(await p.inputValue('#eEvery'), 'custom'); assert.equal(await p.inputValue('#eEveryN'), '3'); assert.equal(await p.inputValue('#eEveryUnit'), 'day');
  // only once again
  await p.selectOption('#eEvery', '0'); await p.click('#eSave');
  await p.waitForFunction(() => { const r = [...document.querySelectorAll('#main .item')].find(x => /water/i.test(x.innerText)); return r && r.querySelector('.due') && !/Every/.test(r.querySelector('.due').textContent); });
  await close(p);
});

test('REMIND-03 repeats can stop at a time: every 15 minutes from 7 pm until 8 pm', async () => {
  const p = await person('Rana Aziz');
  await newReminder(p, 'Take the medicine');
  await p.fill('#eDue', local(tomorrowAt(19)));
  // no end time to pick while it reminds only once
  assert.equal(await p.locator('#eUntilBox:visible').count(), 0);
  await p.selectOption('#eEvery', '15');
  await p.locator('#eUntilBox:visible').waitFor();
  await p.fill('#eUntil', '20:00'); await p.click('#eSave');
  await item(p, 'medicine').locator('.due', { hasText: /Tomorrow 19:00 · 🔁 Every 15 minutes until 20:00/ }).waitFor();
  await p.reload(); await p.locator('body.home').waitFor(); await p.click('#remBtn'); await p.locator('#main.reminders').waitFor();
  await item(p, 'medicine').locator('.due', { hasText: /until 20:00/ }).waitFor({ timeout: 10000 });
  await item(p, 'medicine').locator('.body').click();
  assert.equal(await p.inputValue('#eUntil'), '20:00');
  await p.click('#eUntilClear'); await p.click('#eSave');
  await p.waitForFunction(() => { const r = [...document.querySelectorAll('#main .item')].find(x => /medicine/i.test(x.innerText)); return r && /Every 15 minutes/.test(r.innerText) && !/until/.test(r.innerText); });
  await close(p);
});

test('REMIND-05 the whole reminder can come back: every 15 minutes from 7 pm until 8 pm, every week; ticked, it waits for next week', async () => {
  const p = await person('Huda Saleh');
  await newReminder(p, 'Kids medicine');
  // nothing to bring back until there is a time
  await p.click('#eDueClear'); assert.equal(await p.locator('#eRepeatBox:visible').count(), 0);
  await p.fill('#eDue', local(tomorrowAt(19)));
  await p.locator('#eRepeatBox:visible').waitFor();
  assert.equal(await p.locator('#eRepeatBox label').innerText(), 'Repeat the whole reminder');
  await p.selectOption('#eEvery', '15'); await p.fill('#eUntil', '20:00');
  await p.selectOption('#eRepeat', 'week'); await p.click('#eSave');
  await item(p, 'medicine').locator('.due', { hasText: /Tomorrow 19:00 · 🔁 Every 15 minutes until 20:00 · 📅 Every week/ }).waitFor();
  // kept on the server; the week after shows it in the calendar too
  await p.reload(); await p.locator('body.home').waitFor(); await p.click('#remBtn'); await p.locator('#main.reminders').waitFor();
  await item(p, 'medicine').locator('.due', { hasText: /📅 Every week/ }).waitFor({ timeout: 10000 });
  // ticked: done for now, back a week later, not under Done
  await item(p, 'medicine').locator('.check').click();
  await p.locator('#status', { hasText: 'comes back' }).waitFor();
  await item(p, 'medicine').locator('.due', { hasText: /19:00/ }).waitFor();
  assert.equal(await p.locator('#main .item.done', { hasText: 'medicine' }).count(), 0);
  await p.reload(); await p.locator('body.home').waitFor(); await p.click('#remBtn'); await p.locator('#main.reminders').waitFor();
  await p.waitForFunction(d => { const r = [...document.querySelectorAll('#main .item')].find(x => /medicine/i.test(x.innerText)); return r && !r.classList.contains('done') && !/Tomorrow/.test(r.innerText); }, null, { timeout: 10000 });
  await close(p);
});

test('REMIND-04 one reminder can be shared: it lands on their Reminders page, only its sender changes it', async () => {
  const ann = await person('Amal Haddad', { list: 'Home' });
  const bob = await person('Basel Omar');
  await share(ann, bob.email); await closeShare(ann);
  await newReminder(ann, 'Pick up the kids'); await ann.fill('#eDue', local(tomorrowAt(15)));
  // the people Ann shares with can be picked
  await ann.locator('#eShareBox:visible').waitFor();
  await ann.locator('#eShare .chip', { hasText: 'Basel' }).click();
  await ann.click('#eSave');
  await item(ann, 'kids').locator('.r-with', { hasText: 'Basel' }).waitFor();
  // Bob: on his own Reminders page, from Amal, with the same time; he gets told in the bell
  await bob.locator('#bellBtn .bell-n').waitFor({ timeout: 15000 });
  await bob.reload(); await bob.locator('body.home').waitFor();
  await bob.click('#remBtn'); await bob.locator('#main.reminders').waitFor();
  await item(bob, 'kids').locator('.r-from-tag', { hasText: 'From Amal' }).waitFor({ timeout: 10000 });
  await item(bob, 'kids').locator('.due', { hasText: /Tomorrow 15:00/ }).waitFor();
  // only Amal changes it: Bob sees it, can't save it, can take it off his page
  await item(bob, 'kids').locator('.body').click();
  await bob.locator('#eFrom:visible', { hasText: /only Amal Haddad can change it/i }).waitFor();
  assert.equal(await bob.locator('#eSave:visible, #eShareBox:visible').count(), 0);
  assert.equal(await bob.locator('#eName').isDisabled(), true);
  assert.equal(await bob.textContent('#eDel'), 'Remove from my reminders');
  await bob.click('#eCancel');
  // Amal moves it to 16:00: Bob's copy follows
  await item(ann, 'kids').locator('.body').click();
  await ann.fill('#eDue', local(tomorrowAt(16))); await ann.click('#eSave');
  await item(bob, 'kids').locator('.due', { hasText: /Tomorrow 16:00/ }).waitFor({ timeout: 10000 });
  // Bob takes it off: Amal's no longer says shared
  await item(bob, 'kids').locator('.body').click(); await bob.click('#eDel');
  await bob.waitForFunction(() => !document.querySelector('#main .item'));
  await ann.waitForFunction(() => !document.querySelector('#main .item .r-with'), null, { timeout: 10000 });
  await close(ann, bob);
});

test('PUSH-01 phone notifications turn on and off from the account menu', async () => {
  const p = await person('Sami Aziz');
  // the test browser has no push service, so the browser's side is a stand-in with a real P-256 key
  await p.evaluate(async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const pub = await crypto.subtle.exportKey('raw', kp.publicKey), auth = crypto.getRandomValues(new Uint8Array(16)).buffer;
    let sub = null;
    const make = () => ({ endpoint: 'https://push.example.com/' + Math.random().toString(36).slice(2), getKey: k => k === 'p256dh' ? pub : auth, unsubscribe: async () => { sub = null; return true; } });
    const pm = { getSubscription: async () => sub, subscribe: async o => { if (!(o.applicationServerKey instanceof Uint8Array) || o.applicationServerKey.length !== 65) throw new Error('bad key'); return (sub = make()); } };
    const reg = { pushManager: pm };
    window.PushManager = window.PushManager || function(){};
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', { value: async () => reg });
    let perm = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => perm });
    Notification.requestPermission = async () => (perm = 'granted');
  });
  await p.click('#userBtn');
  await p.locator('#uPush .u-state', { hasText: 'Off' }).waitFor();
  await p.click('#uPush');
  await p.locator('#userSheet .umsg', { hasText: 'Notifications are on' }).waitFor();
  await p.locator('#uPush .u-state.on', { hasText: 'On' }).waitFor();
  await p.click('#uPush');
  await p.locator('#userSheet .umsg', { hasText: 'Notifications are off' }).waitFor();
  await p.locator('#uPush .u-state', { hasText: 'Off' }).waitFor();
  await close(p);
});

const PHOTO = new URL('../../icons/icon-512.png', import.meta.url).pathname;
async function pickFile(p, click){ const [fc] = await Promise.all([p.waitForEvent('filechooser'), click()]); await fc.setFiles(PHOTO); }

test('PHOTO-01 a photo on an item shows as a thumbnail; it opens full size for people on the list, and can be removed', async () => {
  const p = await person('Nora Saleh', { list: 'Groceries' });
  await addItems(p, ['cheese']);
  await item(p, 'cheese').locator('.body').click();
  await pickFile(p, () => p.click('#ePhotoAdd'));
  await p.locator('#ePhotoThumb img').waitFor({ timeout: 15000 });
  await p.click('#eSave');
  await item(p, 'cheese').locator('.item-photo img').waitFor();
  // someone it's shared with (view only) sees it too, full size
  const q = await person('Omar Fares', { list: 'Mine' });
  await share(p, q.email, { role: 'view' }); await closeShare(p);
  await q.reload(); await q.locator('body.home').waitFor();
  await q.locator('.home-row.shared', { hasText: 'Groceries' }).locator('.home-open').click();
  await item(q, 'cheese').locator('.item-photo').click();
  await q.waitForFunction(() => { const i = document.querySelector('#photoView img'); return i && i.src.startsWith('blob:') && i.naturalWidth > 100; });
  assert.equal(await q.locator('#photoRemove').count(), 0);   // view only: no Remove
  await q.click('#photoClose');
  // the owner removes it from the full-size view
  await item(p, 'cheese').locator('.item-photo').click();
  await p.click('#photoRemove');
  await p.locator('#status', { hasText: 'Photo removed' }).waitFor();
  await p.reload(); await p.locator('body.home').waitFor(); await switchList(p, 'Groceries');
  await item(p, 'cheese').waitFor(); assert.equal(await item(p, 'cheese').locator('.item-photo').count(), 0);
  await close(p, q);
});

test('PHOTO-02 a note can have photos: they show in the note and on its card', async () => {
  const p = await person('Huda Karim');
  await newNotebook(p, 'Garden');
  await writeNote(p, 'Roses', 'red ones by the fence');
  await p.locator('.note-card', { hasText: 'Roses' }).click();
  await pickFile(p, () => p.click('#nPhotoAdd'));
  await p.locator('#nPhotos .photo-thumb img').waitFor({ timeout: 15000 });
  await pickFile(p, () => p.click('#nPhotoAdd'));
  await p.waitForFunction(() => document.querySelectorAll('#nPhotos .photo-thumb').length === 2, null, { timeout: 15000 });
  await p.click('#nBack');
  await p.locator('.note-card', { hasText: 'Roses' }).locator('.nc-photos img').nth(1).waitFor();
  await close(p);
});

// ---- contacts (v171) ----
// + New > Contact: the form opens straight away (v176); addContact fills whichever form is open
async function newContact(p){ await openNew(p); await p.click('#newContactsBtn'); await p.locator('#conSheet:not(.hidden)').waitFor(); }
const CON = { name: '#conName', job: '#conJob', company: '#conCompany', phone: '#conPhone', phone2: '#conPhone2', email: '#conEmail', web: '#conWeb', address: '#conAddress', note: '#conNote' };
async function addContact(p, c){
  if (!await p.locator('#conSheet:not(.hidden)').count()) await p.click(await p.locator('body.home').count() ? '#homeKindAdd' : '#addContactBtn');
  await p.locator('#conSheet:not(.hidden)').waitFor();
  if (c.phone2 || c.web || c.address) await p.click('#conMore');
  for (const k in c) await p.fill(CON[k], c[k]);
  await p.click('#conSave'); await contact(p, c.name).waitFor();
}
// v181: my contacts are the people themselves, under Contacts in My pocket
const people = async p => { await p.click('.home-filter .tile[data-filter="contacts"]'); await p.locator('.home-label.has-add.k-contacts').waitFor(); };
const names = p => p.locator('.ct-row .ct-tx b').allInnerTexts();
const contact = (p, name) => p.locator('.ct-row', { hasText: name });
const OMAR = { name: 'Omar Haddad', job: 'Sales manager', company: 'Najd Trading', phone: '+966 55 000 0101', phone2: '011 000 0102', email: 'omar@example.com', web: 'example.com', address: 'King Road, Riyadh', note: 'Met at the building expo' };

test('CONTACT-01 contacts are an A to Z address book: add people, find them by name, company or number, and call from the row', async () => {
  const p = await person('Reem Contacts');
  await newContact(p);
  // a name is needed, and an email address has to look like one
  await p.click('#conSave'); await p.locator('#status', { hasText: 'Write the contact’s name' }).waitFor();
  await p.fill('#conName', 'Zed'); await p.fill('#conEmail', 'nope'); await p.click('#conSave'); await p.locator('#status', { hasText: 'doesn’t look right' }).waitFor();
  await p.fill('#conEmail', '');
  await addContact(p, OMAR); await addContact(p, { name: 'Adam Saleh', company: 'Blue Line', phone: '055 000 0177' }); await addContact(p, { name: 'layla Karim' });
  assert.deepEqual(await p.locator('.ct-row .ct-tx b').allInnerTexts(), ['Adam Saleh', 'layla Karim', 'Omar Haddad']);
  assert.match(await text(p, '.home-label.k-contacts'), /Contacts\s*3/); assert.equal(await p.locator('.home-row').count(), 0);   // no list to open first
  assert.equal(await contact(p, 'Omar').locator('.ct-call').getAttribute('href'), 'tel:+966550000101');
  assert.equal(await contact(p, 'layla').locator('.ct-call').count(), 0);
  for (const [q, name] of [['najd', 'Omar Haddad'], ['0177', 'Adam Saleh'], ['LAYLA', 'layla Karim']]) {
    await p.fill('#homeSearch', q); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 1);
    assert.equal(await p.locator('.ct-row .ct-tx b').innerText(), name);
  }
  await p.fill('#homeSearch', ''); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 3);
  await p.reload(); await p.locator('body.home').waitFor(); await contact(p, 'layla').waitFor();
  assert.deepEqual(await names(p), ['Adam Saleh', 'layla Karim', 'Omar Haddad']);
  await close(p);
});

test('CONTACT-02 a contact’s page shows every detail with call, WhatsApp, email and map links, and a file for the phone’s contacts', async () => {
  const p = await person('Hadi Contacts');
  await newContact(p); await addContact(p, OMAR); await addContact(p, { name: 'Plain Person', web: 'ask reception', phone: '011 000 0102' });
  await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('#contactInfo').waitFor();
  const href = k => p.locator(`#contactActs a[data-act="${k}"]`).getAttribute('href');
  assert.equal(await href('call'), 'tel:+966550000101'); assert.equal(await href('wa'), 'https://wa.me/966550000101'); assert.equal(await href('mail'), 'mailto:omar@example.com');
  assert.match(await href('map'), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=King%20Road/);
  assert.match(await text(p, '#contactInfo'), /Mobile[\s\S]*\+966 55 000 0101[\s\S]*Office number[\s\S]*011 000 0102[\s\S]*omar@example\.com[\s\S]*example\.com[\s\S]*King Road[\s\S]*building expo/);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#contactSave')]);
  assert.equal(dl.suggestedFilename(), 'Omar Haddad.vcf');
  await p.click('#contactBack'); await p.locator('#contactList').waitFor();
  // only what a contact has: no WhatsApp without a country code, and words that aren't a web address are no link
  await contact(p, 'Plain').locator('.ct-open').click(); await p.locator('#contactInfo').waitFor();
  assert.deepEqual(await p.locator('#contactActs a').evaluateAll(as => as.map(a => a.dataset.act)), ['call']);
  assert.equal(await p.locator('#contactInfo a', { hasText: 'reception' }).count(), 0);
  await close(p);
});

test('CONTACT-03 changing a contact saves it for good, and deleting one takes a second tap', async () => {
  const p = await person('Salma Contacts');
  await newContact(p); await addContact(p, OMAR);
  await contact(p, 'Omar').locator('.ct-open').click(); await p.click('#contactEdit');
  assert.equal(await p.inputValue('#conAddress'), OMAR.address);
  await p.fill('#conCompany', 'Gulf Steel'); await p.fill('#conNote', ''); await p.click('#conSave');
  await p.locator('.ct-head', { hasText: 'Gulf Steel' }).waitFor(); await sleep(500);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p);
  await contact(p, 'Gulf Steel').locator('.ct-open').click(); await p.locator('#contactInfo').waitFor();
  assert.doesNotMatch(await text(p, '#contactInfo'), /building expo/);
  await p.click('#contactEdit'); await p.click('#conDel');
  assert.equal(await p.locator('#conSheet:not(.hidden)').count(), 1); await p.locator('#conDel', { hasText: 'Tap again' }).click();
  await p.locator('#main', { hasText: 'No contacts yet' }).waitFor();
  assert.equal(await p.locator('body.home').count(), 1);
  await close(p);
});

test('CONTACT-04 the front and back of a business card: added with the contact, seen full screen, and removed one at a time', async () => {
  const p = await person('Tariq Contacts');
  await newContact(p); await p.fill('#conName', 'Omar Haddad');
  await pickFile(p, () => p.click('#conGal')); await p.locator('.ct-picked[data-side="front"]').waitFor({ timeout: 15000 });
  await pickFile(p, () => p.click('#conAddBack')); await p.locator('.ct-picked[data-side="back"]').waitFor({ timeout: 15000 });
  await p.click('#conSave'); await contact(p, 'Omar').locator('.ct-thumb').waitFor();
  await contact(p, 'Omar').locator('.ct-open').click();
  await p.locator('.ct-pic[data-side="back"] img[src^="blob:"]').waitFor({ timeout: 15000 });
  await p.reload(); await p.locator('body.home').waitFor(); await people(p);
  await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('.ct-pic').nth(1).waitFor();
  await p.click('.ct-pic[data-side="front"]');
  await p.waitForFunction(() => { const i = document.querySelector('#photoView img'); return i && i.src.startsWith('blob:') && i.naturalWidth > 100; });
  assert.equal(await p.locator('#photoRemove').count(), 0); await p.click('#photoClose');
  await p.click('#contactEdit'); await p.click('.ct-picked[data-side="front"] .ct-x'); await p.click('#conSave');
  await p.locator('.ct-sides.one .ct-pic[data-side="back"]').waitFor(); await sleep(500);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p);
  await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('#contactCard').waitFor();
  assert.equal(await p.locator('.ct-pic').count(), 1);
  await close(p);
});

test('CONTACT-05 shared contacts show changes at once; someone who can only view can call and save, not change', async () => {
  const p = await person('Dana Contacts'), q = await person('Faris Viewer', { list: 'Mine' });
  await newContact(p); await addContact(p, OMAR);
  await share(p, q.email, { role: 'view' }); await closeShare(p);
  await q.reload(); await q.locator('body.home').waitFor();
  await q.locator('.home-row.shared', { hasText: 'Contacts' }).locator('.home-open').click();
  await contact(q, 'Omar').waitFor(); assert.equal(await q.locator('#addContactBtn').count(), 0);
  await newContact(p); await p.selectOption('#conBook', { label: 'Contacts (shared)' }); await addContact(p, { name: 'Adam Saleh' }); await contact(q, 'Adam').waitFor();
  await contact(q, 'Omar').locator('.ct-open').click(); await q.locator('#contactSave').waitFor();
  assert.equal(await q.locator('#contactEdit').count(), 0); assert.equal(await q.locator('#contactActs a').count(), 4);
  await close(p, q);
});

test('CONTACT-06 in Arabic, in dark and on a small phone nothing runs off the side, and numbers read left to right', async () => {
  const p = await person('Huda Contacts', { lang: 'ar' });
  await p.setViewportSize({ width: 320, height: 568 }); await p.emulateMedia({ colorScheme: 'dark' });
  await newContact(p); await addContact(p, { ...OMAR, name: 'عبدالرحمن عبدالعزيز الحداد', company: 'شركة نجد للتجارة والمقاولات العامة' });
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(await wide() <= 0); assert.match(await text(p, '.home-label.k-contacts'), /جهات الاتصال/);
  await p.locator('.ct-open').click(); await p.locator('#contactInfo').waitFor(); assert.ok(await wide() <= 0);
  assert.equal(await p.locator('#contactInfo a[href^="tel:"]').first().getAttribute('dir'), 'ltr');
  await p.click('#contactEdit'); assert.ok(await p.evaluate(() => { const b = document.querySelector('#conSheet .box'); return b.scrollWidth <= b.clientWidth; }));
  await close(p);
});

test('CONTACT-08 a contact’s page scrolls evenly: the title that is hidden there does not keep changing size', async () => {
  const p = await person('Rana Scroll');
  await newContact(p); await addContact(p, OMAR); await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('#contactInfo').waitFor();
  await p.setViewportSize({ width: 375, height: 560 });
  const r = await p.evaluate(async () => {
    let n = 0, far = 0; const o = new MutationObserver(ms => { n += ms.length; }); o.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    for (const step of [5, -5]) for (let i = 0; i < 60; i++){ scrollBy(0, step); far = Math.max(far, scrollY); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    o.disconnect(); return { n, far, end: scrollY };
  });
  assert.ok(r.far > 100); assert.equal(r.n, 0); assert.equal(r.end, 0);
  await close(p);
});

test('CONTACT-09 the contact form fits the screen and scrolls: its title, every box and Save can all be reached on a phone', async () => {
  const p = await person('Wafa Form');
  await newContact(p); await addContact(p, OMAR); await contact(p, 'Omar').locator('.ct-open').click();
  for (const height of [852, 667, 420]) {   // the last one is a phone with its keyboard up
    await p.setViewportSize({ width: 393, height }); await p.click('#contactEdit'); await p.locator('#conSheet:not(.hidden)').waitFor();
    const seen = s => p.locator(s).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    assert.ok(await seen('#conTitle'), 'title at ' + height);
    await p.locator('#conSheet .box').evaluate(b => { b.scrollTop = b.scrollHeight; }); assert.ok(await seen('#conSave'), 'Save at ' + height);
    await p.click('#conCancel');
  }
  await close(p);
});

// Chromium has no on-screen keyboard, so this plays an iPhone's: the screen stays as tall as it was, `covered` of it is under
// the keyboard, and Safari may have moved what is seen down by `top`
async function keyboard(p, covered, top = 0){
  await p.evaluate(([covered, top]) => {
    const vv = window.visualViewport;
    if (!window.__key){ const h = innerHeight; Object.defineProperty(vv, 'height', { get: () => h - window.__key.covered }); Object.defineProperty(vv, 'offsetTop', { get: () => window.__key.top }); }
    window.__key = { covered, top }; vv.dispatchEvent(new Event('resize'));
  }, [covered, top]);
  await sleep(120);
}
// can this be seen between the top of what is shown and the keyboard?
const above = (p, sel) => p.locator(sel).evaluate(e => { const r = e.getBoundingClientRect(), v = visualViewport; return r.height > 0 && r.top >= v.offsetTop - 1 && r.bottom <= v.offsetTop + v.height + 1; });
const toEnd = (p, box) => p.locator(box).evaluate(b => { b.scrollTop = b.scrollHeight; });

test('KEYB-01 iPhone keyboard up in the contact form: it stays above the keyboard, scrolls from its title to Save, and keeps the box being typed in in sight', async () => {
  const p = await person('Yara Keys');
  await newContact(p); await addContact(p, OMAR); await contact(p, 'Omar').locator('.ct-open').click(); await p.click('#contactEdit');
  for (const top of [0, 140]) {
    await p.focus('#conAddress'); await keyboard(p, 336, top);
    assert.ok(await above(p, '#conAddress'), 'the box being typed in, ' + top);
    await toEnd(p, '#conSheet .box'); assert.ok(await above(p, '#conSave'), 'Save, ' + top); assert.ok(await above(p, '#conNote'), 'the note, ' + top);
    await p.locator('#conSheet .box').evaluate(b => { b.scrollTop = 0; }); assert.ok(await above(p, '#conTitle'), 'the title, ' + top);
    // Safari's own scroll events don't pull the form back to the box
    await p.evaluate(() => visualViewport.dispatchEvent(new Event('scroll'))); await sleep(80); assert.ok(await above(p, '#conTitle'));
    // the next box
    await p.focus('#conNote'); await sleep(120); assert.ok(await above(p, '#conNote'));
  }
  // the keyboard goes: the form has the whole screen again
  await p.evaluate(() => document.activeElement.blur()); await keyboard(p, 0);
  assert.equal(await p.locator('html.kb-up').count(), 0);
  assert.equal(await p.locator('#conSheet').evaluate(e => Math.round(e.getBoundingClientRect().bottom)), 844);
  await close(p);
});

test('KEYB-02 iPhone keyboard up in the other forms: their last button can be reached above the keyboard', async () => {
  const p = await person('Zain Keys', { list: 'Groceries' });
  const check = async (field, box, last) => {
    await p.focus(field); await keyboard(p, 336, 60); assert.ok(await above(p, field), field);
    await toEnd(p, box); assert.ok(await above(p, last), last); await p.evaluate(() => document.activeElement.blur()); await keyboard(p, 0);
  };
  await openNew(p); await p.click('#newCircleBtn'); await check('#lEach', '#listSheet .box', '#lSave');
  await p.fill('#lName', 'Company circle'); await p.fill('#lEach', '1000'); await p.click('#lSave'); await p.click('#addMemberBtn');
  await check('#cirNote', '#cirSheet .box', '#cirSave'); await p.click('#cirCancel');
  await newCollect(p, 'Gift'); await p.click('#addPayerBtn'); await check('#colNote', '#colSheet .box', '#colSave'); await p.click('#colCancel');
  await switchList(p, 'Groceries'); await addItems(p, ['milk']); await item(p, 'milk').locator('.body').click();
  await check('#eNote', '#sheet .box', '#eSave');
  await close(p);
});

const chip = (p, name) => p.locator('#conLabels [data-label]', { hasText: name });
const labelsOn = (p, name) => contact(p, name).locator('.ct-label').allInnerTexts();
async function newLabel(p, name){ await p.click('#conLabelAdd'); await p.fill('#conLabel', name); await p.press('#conLabel', 'Enter'); }

test('CONTACT-07 + New, then Contact opens the form with no list to make first, and everyone added joins the one list of people', async () => {
  const p = await person('Lama Direct');
  // cancelling leaves nothing behind
  await newContact(p); assert.equal(await p.locator('#conBook:visible').count(), 0); await p.click('#conCancel');
  assert.equal(await p.locator('.home-row, .ct-row').count(), 0);
  await newContact(p); await addContact(p, { name: 'Omar Haddad' });
  // no question about where to save, and no label unless one is picked
  await newContact(p); assert.equal(await p.locator('#conBook:visible').count(), 0);
  await addContact(p, { name: 'Adam Saleh' }); await contact(p, 'Omar').waitFor(); assert.equal(await p.locator('.ct-row').count(), 2);
  assert.equal(await p.locator('.ct-label, #contactLabels, #contactGroups').count(), 0);
  await close(p);
});

test('CONTACT-12 labels: written once and picked after that, shown on the person, and a tap on one shows only its people', async () => {
  const p = await person('Noura Labels');
  await newContact(p); await newLabel(p, 'Gold market'); await newLabel(p, 'Work'); await addContact(p, OMAR);
  assert.deepEqual(await labelsOn(p, 'Omar'), ['Gold market', 'Work']);
  // the labels in use are there to pick, none is picked beforehand, and the same one written another way isn't a second one
  await p.click('#homeKindAdd'); assert.deepEqual(await p.locator('#conLabels [aria-pressed]').evaluateAll(x => x.map(e => e.textContent + e.getAttribute('aria-pressed'))), ['Gold marketfalse', 'Workfalse']);
  await newLabel(p, ' gold  MARKET '); assert.equal(await p.locator('#conLabels [data-label]').count(), 2); await addContact(p, { name: 'Huda Nasser' });
  // one left in the box is kept too, without Enter
  await p.click('#homeKindAdd'); await p.click('#conLabelAdd'); await p.fill('#conLabel', 'Family'); await addContact(p, { name: 'Faisal Karim' });
  await addContact(p, { name: 'Adam Saleh' }); assert.deepEqual(await labelsOn(p, 'Adam'), []);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p); await contact(p, 'Omar').waitFor();
  const filter = async x => { await p.locator('#contactLabels .chip', { hasText: x }).click(); return names(p); };
  assert.deepEqual(await p.locator('#contactLabels .chip').allInnerTexts(), ['Everyone', 'Family', 'Gold market', 'Work']);
  assert.deepEqual(await filter('Gold market'), ['Huda Nasser', 'Omar Haddad']); assert.deepEqual(await filter('Family'), ['Faisal Karim']);
  // a new person without that label still shows after Save
  await addContact(p, { name: 'Zaid Ali' }); assert.equal((await names(p)).length, 5); assert.equal(await p.locator('#contactLabels .on').innerText(), 'Everyone');
  // found by a label from the search box; taking the last one off removes its chip
  await p.fill('#homeSearch', 'family'); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 1); await p.fill('#homeSearch', '');
  await contact(p, 'Faisal').locator('.ct-open').click(); await p.locator('.ct-head .ct-label', { hasText: 'Family' }).waitFor();
  await p.click('#contactEdit'); await chip(p, 'Family').click(); await p.click('#conSave'); await p.locator('.ct-head .ct-label').waitFor({ state: 'detached' });
  await p.click('#contactBack'); await contact(p, 'Omar').waitFor(); assert.deepEqual(await p.locator('#contactLabels .chip').allInnerTexts(), ['Everyone', 'Gold market', 'Work']);
  await sleep(500); await p.reload(); await p.locator('body.home').waitFor(); await people(p); await contact(p, 'Faisal').waitFor(); assert.deepEqual(await labelsOn(p, 'Faisal'), []);
  await close(p);
});

// a contacts list the way it was made before labels: a named group, and people without a word about labels
const makeOldBook = (p, name, names) => p.evaluate(async ([name, names]) => {
  const call = async (path, body) => { const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('sl.token') }, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json().catch(() => null); };
  const owner = JSON.parse(localStorage.getItem('sl.user')).uid, list = 'oldbook1';
  await call('/api/act/list.create', { id: list, name, emoji: '📇', type: 'contacts' });
  for (const [i, n] of names.entries()) await call('/api/act/contact.add', { owner, list, id: 'oldp' + i, name: n });
}, [name, names]);

test('CONTACT-13 a contacts list from before labels: its name is the label of those in it, it can be taken off, and new people do not get it', async () => {
  const p = await person('Rami Before');
  await makeOldBook(p, 'Gold Market', ['Huda Nasser', 'Omar Haddad']);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p); await contact(p, 'Omar').waitFor();
  assert.deepEqual(await labelsOn(p, 'Omar'), ['Gold Market']); assert.equal(await p.locator('.home-row').count(), 0);
  await addContact(p, { name: 'Adam Saleh' }); await contact(p, 'Omar').waitFor(); assert.deepEqual(await labelsOn(p, 'Adam'), []);
  await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('#contactSave').waitFor(); await p.click('#contactEdit');
  assert.equal(await chip(p, 'Gold Market').getAttribute('aria-pressed'), 'true'); await chip(p, 'Gold Market').click(); await p.click('#conSave');
  await p.locator('.ct-head .ct-label').waitFor({ state: 'detached' }); await sleep(500);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 3);
  assert.deepEqual(await labelsOn(p, 'Omar'), []); assert.deepEqual(await labelsOn(p, 'Huda'), ['Gold Market']); assert.deepEqual(await labelsOn(p, 'Adam'), []);
  await close(p);
});

test('KEYB-03 a new form puts the cursor in its first box, but never takes it from another box someone is typing in', async () => {
  const p = await person('Hind Keys');
  const at = (open, box) => p.evaluate(async ([open, box]) => { document.querySelector(open).click(); if (box) document.querySelector(box).focus(); await new Promise(r => setTimeout(r, 350)); return '#' + document.activeElement.id; }, [open, box]);
  await openNew(p); assert.equal(await at('#newCircleBtn', '#lEach'), '#lEach'); await p.locator('#listSheet button', { hasText: 'Cancel' }).click();
  await openNew(p); assert.equal(await at('#newCircleBtn', null), '#lName'); await p.locator('#listSheet button', { hasText: 'Cancel' }).click();
  await newSplit(p, 'Weekend away'); assert.equal(await at('#addExpenseBtn', '#expAmount'), '#expAmount'); await p.click('#expCancel');
  assert.equal(await at('#addExpenseBtn', null), '#expName');
  await close(p);
});

test('CONTACT-10 contacts have no list in between: the people show in My pocket in every layout, a tap opens the person, and ‹ comes back to the same place', async () => {
  const p = await person('Rana People', { list: 'Groceries' });
  await p.click('#homeBtn');
  await newContact(p); await addContact(p, OMAR);
  for (const name of ['Badr', 'Celine', 'Dalia', 'Eman', 'Adam Saleh']) await addContact(p, { name });
  await contact(p, 'Omar').locator('.ct-open').click(); await p.locator('#contactInfo').waitFor();
  assert.equal(await p.locator('#listSearchBtn:visible, #editListBtn:visible').count(), 0);   // no list bar above the person
  // the page scrolls evenly: the hidden title doesn't keep shrinking and growing under it
  await p.setViewportSize({ width: 390, height: 480 });
  assert.equal(await p.evaluate(async () => {
    let n = 0; const o = new MutationObserver(ms => { n += ms.length; }); o.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    for (const step of [12, -12]) for (let i = 0; i < 25; i++){ scrollBy(0, step); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    o.disconnect(); return n;
  }), 0);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.match(await text(p, '#contactBack'), /Contacts/); await p.click('#contactBack');
  await p.locator('body.home .home-label.has-add.k-contacts').waitFor(); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 6);
  // Z to A, and it is remembered
  await p.click('#homeSortBtn'); assert.deepEqual(await p.locator('#sortSheet .sort-opt').evaluateAll(x => x.map(e => e.dataset.sort)), ['name', 'nameZ', 'newest', 'oldest']);
  await p.click('#sortSheet [data-sort="nameZ"]'); assert.equal((await names(p))[0], 'Omar Haddad');
  await p.click('#homeSortBtn'); await p.click('#sortSheet [data-sort="name"]');
  // among everything else: the first five and See all, never a row for the list itself
  await p.reload(); await p.locator('body.home').waitFor(); await contact(p, 'Adam').waitFor();
  for (const layout of ['rows', 'compact', 'grid', 'cards', 'shelves', 'recent']) {
    await p.click('#homeViewBtn'); await p.click(`#viewSheet .vw-lay[data-layout="${layout}"]`); await p.click('#viewDone');
    assert.deepEqual(await names(p), ['Adam Saleh', 'Badr', 'Celine', 'Dalia', 'Eman'], layout);
    assert.deepEqual(await p.locator('.home-row b').allInnerTexts(), ['Groceries'], layout);
  }
  await contact(p, 'Badr').locator('.ct-open').click(); await p.locator('#contactSave').waitFor(); await p.click('#contactBack');
  await p.locator('body.home .home-filter .tile.on[data-filter="all"]').waitFor();
  await p.locator('.home-label.k-contacts .home-see').click(); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 6);
  // found from the search box by a phone number, from anywhere in My pocket
  await p.click('.home-filter .tile[data-filter="all"]'); await p.fill('#homeSearch', '0101'); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 1);
  assert.deepEqual(await names(p), ['Omar Haddad']); await p.fill('#homeSearch', '');
  // the list switcher leads to the people too
  await p.locator('.home-row', { hasText: 'Groceries' }).locator('.home-open').click(); await switchToPeople(p);
  await p.locator('body.home .home-label.has-add.k-contacts').waitFor(); assert.equal((await names(p)).length, 6);
  await close(p);
});
const switchToPeople = async p => { await p.click('#listSearchBtn'); await p.locator('#listPicker .lp-row', { hasText: 'Contacts' }).click(); };

test('CONTACT-11 contacts I share say who has them, under the people; the list opens from there, and what others share stays under Shared with you', async () => {
  const p = await person('Ola Shares'), q = await person('Faris Viewer', { list: 'Mine' });
  await newContact(p); await addContact(p, OMAR); assert.equal(await p.locator('#contactGroups').count(), 0);
  await share(p, q.email, { role: 'view', open: ['Contacts'] }); await closeShare(p);
  await p.reload(); await p.locator('body.home').waitFor(); await people(p); await p.locator('#contactGroups', { hasText: 'Shared by you' }).waitFor();
  await p.locator('.home-row', { hasText: 'Contacts' }).locator('.home-open').click(); await p.locator('.ltab.on', { hasText: 'Contacts' }).waitFor(); await contact(p, 'Omar').waitFor();
  // someone new is only for me unless I say otherwise
  await p.click('#homeBtn'); await newContact(p); assert.equal(await p.locator('#conBook option:checked').innerText(), 'My contacts (only me)'); await addContact(p, { name: 'Private Person' });
  await newContact(p); await p.selectOption('#conBook', { label: 'Contacts (shared)' }); await addContact(p, { name: 'Adam Saleh' });
  await people(p); await p.waitForFunction(() => document.querySelectorAll('.ct-row').length === 3); await sleep(500);
  await q.reload(); await q.locator('body.home').waitFor(); await q.locator('.home-row.shared', { hasText: 'Contacts' }).waitFor();
  assert.equal(await q.locator('.ct-row').count(), 0); assert.equal(await q.locator('.home-filter .tile[data-filter="contacts"]').count(), 0);
  await close(p, q);
});

// ---- attachments on a list (v163) ----
const PDF = { name: 'Flight tickets.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(700_000, 65)]) };
// from the strip's Add button: which = 'fileDoc' (a file) or 'filePhoto' (a picture)
async function attach(p, file, which = 'fileDoc'){
  await p.click('#fileAdd');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#' + which)]);
  await fc.setFiles(file);
}
const tile = (p, name) => p.locator('#files .at-tile[data-file]', { hasText: name });

// the parts every Word file has: the server looks for them
const DOCX = { name: 'Plan.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(zip([['[Content_Types].xml', Buffer.from('<Types/>')], ['word/document.xml', Buffer.from('<w:document/>')]])) };

test('FILE-01 a list holds up to three attachments: a PDF, a photo and a Word file; the strip says how many and Add goes when it is full', async () => {
  const p = await person('Nora Saleh');
  await newList(p, 'Trip', 'packing');
  assert.equal(await p.locator('#files .at-row').count(), 0);   // nothing yet: one line with + Add
  await attach(p, PDF);
  await tile(p, 'Flight tickets.pdf').waitFor();
  await p.locator('#status', { hasText: 'File added' }).waitFor();
  assert.match(await text(p, '#files .at-n'), /1 of 3/);
  await attach(p, PHOTO, 'filePhoto');
  await tile(p, 'icon-512').locator('img').waitFor();
  await attach(p, DOCX);
  await tile(p, 'Plan.docx').waitFor();
  assert.match(await text(p, '#files .at-n'), /3 of 3/);
  assert.equal(await p.locator('#fileAdd').count(), 0);
  // still there after opening the app again; not on the home page or in History, and never on a notebook
  await p.reload(); await p.locator('body.home').waitFor(); assert.equal(await p.locator('#files').isVisible(), false);
  await switchList(p, 'Trip'); await tile(p, 'Plan.docx').waitFor();
  await p.click('#mHist'); await p.locator('#files').waitFor({ state: 'hidden' }); await p.click('#mPlan'); await p.locator('#files').waitFor();
  await p.click('#tabHome'); await p.locator('body.home').waitFor();
  await newNotebook(p, 'Ideas'); assert.equal(await p.locator('#files').isVisible(), false);
  await close(p);
});

test('FILE-02 someone the list is shared with sees a new attachment at once and opens it; view only cannot add or delete; an editor can', async () => {
  const p = await person('Huda Karim'), q = await person('Omar Fares', { list: 'Mine' }), r = await person('Lama Odeh', { list: 'Mine' });
  await newList(p, 'Trip', 'packing');
  await share(p, q.email, { role: 'view' }); await closeShare(p); await share(p, r.email, { role: 'edit' }); await closeShare(p);
  for (const x of [q, r]){ await x.reload(); await x.locator('body.home').waitFor(); await x.locator('.home-row.shared', { hasText: 'Trip' }).locator('.home-open').click(); await x.locator('#listSearchBtn.on', { hasText: 'Trip' }).waitFor(); }
  assert.equal(await q.locator('#files').isVisible(), false);   // nothing to see and nothing to add
  await attach(p, PDF);
  await tile(q, 'Flight tickets.pdf').click();   // arrives by itself
  assert.match(await text(q, '#fileSheet'), /PDF · 684 KB[\s\S]*Added by Huda Karim/);
  assert.equal(await q.locator('#fileDelete, #fileAdd').count(), 0);
  await q.locator('#fileSave[href]').waitFor();
  const [dl] = await Promise.all([q.waitForEvent('download'), q.click('#fileSave')]);
  assert.equal(dl.suggestedFilename(), 'Flight tickets.pdf');
  const got = await q.evaluate(async u => { const x = await fetch(u); return [x.headers.get('content-type'), (await x.arrayBuffer()).byteLength]; }, await q.getAttribute('#fileOpen', 'href'));
  assert.deepEqual(got, ['application/pdf', PDF.buffer.length]);
  // the editor deletes it (asked once more), and it goes from everyone's screen, open sheet included
  await tile(r, 'Flight tickets.pdf').click(); await r.click('#fileDelete');
  await r.locator('#fileDelete', { hasText: 'Tap again' }).click();
  await r.locator('#status', { hasText: 'File deleted' }).waitFor();
  await q.locator('#fileSheet').waitFor({ state: 'detached' }); await q.locator('#files').waitFor({ state: 'hidden' });
  await close(p, q, r);
});

test('FILE-03 a file that is too big, empty, of another kind or not what its name says is refused with the reason, and the list stays as it was', async () => {
  const p = await person('Rami Adel', { list: 'Groceries' });
  for (const [f, why] of [[{ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from('<b>x</b>') }, /kind of file/],
    [{ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 65) }, /too big/], [{ name: 'bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ not a PDF at all') }, /doesn't match its name/], [{ name: 'none.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) }, /empty/]]){
    await attach(p, f);
    await p.locator('#status', { hasText: why }).waitFor();
    assert.equal(await p.locator('#files .at-tile[data-file]').count(), 0);
  }
  await p.context().setOffline(true); await p.click('#fileAdd');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#fileDoc')]); await fc.setFiles(PDF);
  await p.locator('#status', { hasText: /need a connection/ }).waitFor();
  await close(p);
});

test('FILE-04 Arabic: the attachments strip and its pop-ups read right to left and fit a small phone', async () => {
  const p = await person('سارة', { lang: 'ar' });
  await p.setViewportSize({ width: 320, height: 640 });
  await newList(p, 'رحلة', 'packing');
  await attach(p, { ...PDF, name: 'تذاكر الطيران والفندق لشهر يناير القادم.pdf' }); await attach(p, PHOTO, 'filePhoto');
  await p.locator('#files .at-tile[data-file]').nth(1).waitFor();
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await fits());
  const [a, b] = await p.locator('#files .at-tile[data-file]').evaluateAll(x => x.map(e => e.getBoundingClientRect().left));
  assert.ok(a > b, 'the first file is on the right');
  await p.locator('#files .at-tile[data-file]').first().click();
  assert.match(await text(p, '#fileSheet'), /فتح/);
  const box = await p.locator('#fileSheet .box').evaluate(e => ({ over: e.scrollWidth - e.clientWidth, bottom: e.getBoundingClientRect().bottom - innerHeight }));
  assert.ok(box.over <= 0 && box.bottom <= 0, JSON.stringify(box));
  await p.keyboard.press('Escape'); await p.locator('#fileSheet').waitFor({ state: 'detached' });
  await close(p);
});

test('FILE-06 on an iPhone, Choose a file opens Files at once and Choose a photo takes documents too; the picker stays on the page until a file is chosen', async () => {
  const p = await phone(browser, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });
  await p.goto(BASE + '/'); await register(p, 'Sami Noor', email('sami'));
  await newList(p, 'Trip', 'packing');
  const inputs = p.locator('input[type=file]');
  const pick = async which => {
    await p.click('#fileAdd');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#' + which)]);
    assert.equal(await inputs.count(), 1, 'on the page while the person is choosing');
    return [fc, await inputs.getAttribute('accept')];
  };
  // any picture kind here would bring up the iPhone's own Photo Library / Take Photo / Choose File menu first
  let [fc, accept] = await pick('fileDoc');
  assert.match(accept, /\.pdf/); assert.doesNotMatch(accept, /image|jpg|png|heic/);
  await fc.setFiles(PDF); await tile(p, 'Flight tickets.pdf').waitFor(); assert.equal(await inputs.count(), 0);
  [fc, accept] = await pick('filePhoto');
  assert.match(accept, /^image\/\*,.*\.pdf/);
  await fc.setFiles({ ...PDF, name: 'Hotel.pdf' }); await tile(p, 'Hotel.pdf').waitFor(); assert.equal(await inputs.count(), 0);
  // closing the picker without choosing leaves nothing behind
  await pick('fileDoc'); await inputs.evaluate(i => i.dispatchEvent(new Event('cancel')));
  assert.equal(await inputs.count(), 0);
  await close(p);
});

// ---- weight tracker (v109) ----
async function newWeight(p, name, { unit = 'kg', start = '', goal = '', aim = 'lose' } = {}){
  await openNew(p); await p.click('#newWeightBtn');
  await p.click(`.aim-pick .chip[data-aim="${aim}"]`);
  assert.equal(await p.locator('#lLimit, .type-pick').count(), 0);
  await p.fill('#lName', name); await p.click(`.unit-pick .chip[data-unit="${unit}"]`);
  if (start) await p.fill('#lStart', start); if (goal) await p.fill('#lGoal', goal);
  await p.click('#lSave'); await p.locator('#weightCard').waitFor();
}
async function weighIn(p, text){ await p.fill('#addInput', text); await p.press('#addInput', 'Enter'); await sleep(200); }
test('WEIGHT-01 weight tracker: weigh-ins, progress to the goal, chart, edit the date', async () => {
  const p = await person('Hala Saeed');
  await newWeight(p, 'My weight', { start: '92', goal: '82' });
  await p.locator('#main .empty', { hasText: 'No weigh-ins yet' }).waitFor();
  assert.equal(await p.locator('#mTick:visible, #mHist:visible, #addAmount:visible').count(), 0);
  // "90.5" alone, then one with a note; a word without a number is refused
  await weighIn(p, '90.5');
  await p.locator('#wCurrent', { hasText: '90.5 kg' }).waitFor();
  await p.locator('#wChartSoon, .w-soon').first().waitFor();
  // only numbers go in the box: letters typed are dropped
  await weighIn(p, '89.7 kg');
  await p.locator('#wChange.good', { hasText: '↓ 0.8 kg since last time' }).waitFor();
  assert.match(await text(p, '#wSoFar'), /↓ 2.3 kg/);
  assert.match(await text(p, '#wGoalStat'), /Goal\s*82 kg/i);
  assert.match(await text(p, '#wToGo'), /To go\s*7.7 kg/i);
  assert.match(await text(p, '#wPct'), /23% of the way/);
  assert.match(await text(p, '#wCheer'), /2.3 kg lost so far/);
  await p.locator('#weightChart svg .w-goal').waitFor({ state: 'attached' });
  assert.equal(await p.locator('#weightChart .w-dot').count(), 2);
  await p.fill('#addInput', 'feeling good');
  assert.equal(await p.inputValue('#addInput'), '');
  // a big jump (a typing slip?) is checked first: Add again keeps it
  await weighIn(p, '30');
  await p.locator('#status', { hasText: 'far from your last weight' }).waitFor();
  assert.equal(await p.locator('#main .weigh-in').count(), 2);
  await weighIn(p, '30');
  await p.locator('#wCurrent', { hasText: '30 kg' }).waitFor();
  await p.locator('#main .weigh-in').first().locator('.body').click();
  await p.click('#eDel');
  await p.locator('#wCurrent', { hasText: '89.7 kg' }).waitFor();
  assert.equal(await p.locator('#main .weigh-in').count(), 2);
  // newest first; tap to add a note and change the weight and the date
  const first = p.locator('#main .weigh-in').first();
  await first.locator('.body').click();
  await p.fill('#eNote', 'after the gym'); await p.click('#eSave');
  await p.locator('#main .weigh-in').first().filter({ hasText: 'after the gym' }).waitFor();
  await first.locator('.body').click();
  await p.locator('#eDayBox:not(.hidden)').waitFor();
  assert.equal(await p.locator('#eCatsBox:visible, #eQtyBox:visible, #eDueBox:visible').count(), 0);
  await p.fill('#eAmount', '81.9'); await p.fill('#eDay', '2026-12-01'); await p.click('#eSave');
  // 81.9 is now dated 1 Dec, older than today's 90.5
  await p.locator('#wCurrent', { hasText: '90.5 kg' }).waitFor();
  await p.locator('#wChange.away', { hasText: '↑ 8.6 kg' }).waitFor();
  // move the 90.5 weigh-in to an earlier day: 81.9 becomes the latest
  await p.locator('#main .weigh-in').first().locator('.body').click();
  await p.fill('#eDay', '2026-11-25'); await p.click('#eSave');
  await p.locator('#wCheer', { hasText: 'You reached your goal' }).waitFor();
  assert.match(await text(p, '#wToGo'), /Done/);
  assert.match(await text(p, '#summary'), /goal reached/);
  // it survives a reload (saved by the server) and shows in My pocket under its own filter
  await p.reload(); await switchList(p, 'My weight');
  await p.locator('#wCurrent', { hasText: '81.9 kg' }).waitFor({ timeout: 15000 });
  await p.click('#homeBtn');
  await p.locator('.home-filter .chip[data-filter="weight"]').waitFor();
  await p.locator('.home-row', { hasText: 'My weight' }).filter({ hasText: /81.9 kg/ }).first().waitFor({ timeout: 15000 });
  await close(p);
});
test('WEIGHT-02 weight tracker in Arabic, in lb, gaining, shared view only', async () => {
  const p = await person('Omar Ali', { lang: 'ar' }), v = await person('Sara Ali', { list: 'Groceries' });
  await newWeight(p, 'وزني', { unit: 'lb', start: '150', aim: 'gain' });
  // no goal yet: the owner can set one from the card
  await p.locator('#setGoalBtn').waitFor();
  await weighIn(p, '١٥٢٫٤');
  await p.locator('#wCurrent', { hasText: '152.4 رطل' }).waitFor();
  // gaining: a goal below the start is refused
  await p.click('#setGoalBtn'); await p.fill('#lGoal', '140'); await p.click('#lSave');
  await p.locator('#listSheet .lerr', { hasText: 'أعلى من وزن البداية' }).waitFor();
  await p.fill('#lGoal', '160'); await p.click('#lSave');
  // gaining toward 160: up is good news
  await p.locator('#wChange.good', { hasText: '↑' }).waitFor();
  await p.locator('#wPct', { hasText: '24%' }).waitFor();
  await share(p, v.email, { role: 'view' }); await closeShare(p);
  await v.reload(); await openShared(v, 'Omar', 'وزني');
  await v.locator('#wCurrent', { hasText: '152.4 lb' }).waitFor({ timeout: 15000 });
  assert.equal(await v.locator('#addbar:visible').count(), 0);
  await close(p, v);
});

// ---- collect money (v138): who pays how much, by cash or bank transfer (with the bank's name), and who hasn't yet ----
async function newCollect(p, name, { goal = '', each = '', currency = '' } = {}){
  await openNew(p); await p.click('#newCollectBtn');
  assert.equal(await p.locator('#lLimit, .type-pick').count(), 0);
  await p.fill('#lName', name);
  if (goal) await p.fill('#lGoalAmt', goal); if (each) await p.fill('#lEach', each); if (currency) await p.fill('#lCurrency', currency);
  await p.click('#lSave'); await p.locator('#addPayerBtn').waitFor();
}
// a bank drop-down: a bank on the list by any of its names, or "Other…" and the name typed
async function pickBank(p, id, name){
  const v = await p.evaluate(([id, n]) => { const sel = document.getElementById(id + 'Sel'), k = n.trim().toLowerCase();
    const o = [...sel.options].find(o => o.value && o.value !== '*' && (o.value.toLowerCase() === k || o.textContent.toLowerCase() === k || o.textContent.toLowerCase().includes(k) || o.value.toLowerCase().includes(k)));
    return o ? o.value : '*'; }, [id, name]);
  await p.selectOption('#' + id + 'Sel', v);
  if (v === '*') await p.fill('#' + id, name);
}
async function addPayer(p, name, amount, { how = 'cash', bank = '', toBank = '', paid = true, pick = false } = {}){
  await p.click('#addPayerBtn'); await p.locator('#colSheet:not(.hidden)').waitFor();
  if (pick) await p.locator('#colPeople .chip', { hasText: name }).click(); else await p.fill('#colName', name);
  if (amount !== null) await p.fill('#colAmount', amount);
  await p.click(`#colHow .chip[data-method="${how}"]`);
  if (bank) await pickBank(p, 'colBank', bank);
  if (toBank) await pickBank(p, 'colToBank', toBank);
  await p.click(`#colPaid .chip[data-paid="${paid}"]`);
  await p.click('#colSave'); await p.locator('#colSheet.hidden').waitFor({ state: 'attached' });
}
const payer = (p, name) => p.locator('#main .col-row').filter({ hasText: name }).first();

test('COLLECT-01 collect money: people by name, cash or a transfer from their bank to mine, paid or still to pay, totals by where received', async () => {
  const p = await person('Maha Fahad');
  await newCollect(p, 'Gift for Sara', { goal: '450', each: '100', currency: 'SAR' });
  await p.locator('#main .empty', { hasText: 'Nobody added yet' }).waitFor();
  assert.equal(await p.locator('#mTick:visible, #mHist:visible, #addbar:visible').count(), 0);
  // only the card's bar shows; the header's bar stays hidden (v143)
  assert.equal(await p.locator('header .progress:visible').count(), 0);
  // the amount asked of each person is filled in; a bank transfer needs their bank and which of mine got it
  await p.click('#addPayerBtn');
  assert.equal(await p.inputValue('#colAmount'), '100');
  // v145: amounts get thousands commas as they are typed
  await p.fill('#colAmount', ''); await p.type('#colAmount', '12500.5');
  assert.equal(await p.inputValue('#colAmount'), '12,500.5');
  await p.fill('#colAmount', '100');
  assert.match(await text(p, '#colCur'), /SAR/);
  await p.fill('#colName', 'Uncle Amr'); await p.click('#colHow .chip[data-method="bank"]');
  await p.locator('#colBankBox:not(.hidden)').waitFor();
  // both are drop-downs of the banks in Saudi Arabia, with Other… to type a name
  assert.ok(await p.locator('#colBankSel option').count() >= 12);
  assert.equal(await p.locator('#colBank:visible').count(), 0);
  await p.click('#colSave');
  await p.locator('#status', { hasText: 'Write the bank they sent it from' }).waitFor();
  await p.selectOption('#colBankSel', '*'); await p.locator('#colBank:visible').waitFor();
  await p.fill('#colBank', 'Tamkeen Credit'); await p.click('#colSave');
  await p.locator('#status', { hasText: 'Write which of your banks received it' }).waitFor();
  await p.selectOption('#colToBankSel', { label: 'Al Rajhi Bank' }); await p.click('#colSave');
  await payer(p, 'Uncle Amr').locator('.col-how-line', { hasText: '🏦 Tamkeen Credit → Al Rajhi Bank' }).waitFor();
  await addPayer(p, 'Huda', '150', { how: 'cash' });
  // my bank used before is picked already for the next one
  await p.click('#addPayerBtn'); await p.click('#colHow .chip[data-method="bank"]');
  assert.equal(await p.inputValue('#colToBankSel'), 'Al Rajhi Bank');
  await p.click('#colCancel');
  await addPayer(p, 'Omar', null, { how: 'bank', bank: 'Riyad', toBank: 'Al Rajhi' });
  await addPayer(p, 'Lina', null, { paid: false });
  // the card: collected of the goal, still to pay, and where it was received
  await p.locator('#collectCard .cc-amt', { hasText: '350 SAR' }).waitFor();
  assert.match(await text(p, '#collectPct'), /78%/);
  assert.match(await text(p, '#collectCard .cc-goal'), /of 450 SAR · 100 SAR still to collect/);
  assert.match(await text(p, '#ccWaiting'), /100 SAR\s*1 person/);
  assert.match(await text(p, '#collectWays'), /Where it was received[\s\S]*💵 Cash\s*1 person\s*150 SAR[\s\S]*🏦 Al Rajhi Bank\s*2 people\s*200 SAR/);
  assert.match(await text(p, '#summary'), /350 SAR collected of 450 SAR/);
  // still to pay come first, with a Paid button
  assert.match(await text(p, '#collectWaiting'), /Still to pay · 1[\s\S]*Lina[\s\S]*Not paid yet/);
  await payer(p, 'Lina').locator('.col-mark').click();
  await p.locator('#status', { hasText: 'Lina paid 100 SAR' }).waitFor();
  assert.equal(await p.locator('#collectWaiting').count(), 0);
  await p.locator('#collectCard .cc-goal', { hasText: 'The whole 450 SAR is in' }).waitFor();
  // tap a person to change how they paid: cash drops the bank
  await payer(p, 'Omar').click();
  await p.locator('#colSheet:not(.hidden) #colTitle', { hasText: 'Edit payment' }).waitFor();
  assert.equal(await p.inputValue('#colBankSel'), 'Riyad Bank'); assert.equal(await p.inputValue('#colToBankSel'), 'Al Rajhi Bank');
  await p.click('#colHow .chip[data-method="cash"]'); await p.fill('#colAmount', '80'); await p.click('#colSave');
  await payer(p, 'Omar').locator('.col-how-line', { hasText: '💵 Cash' }).waitFor();
  assert.match(await text(p, '#collectWays'), /💵 Cash\s*3 people\s*330 SAR[\s\S]*🏦 Al Rajhi Bank\s*1 person\s*100 SAR/);
  // it stays after a reload, and My pocket shows the total
  await p.reload(); await switchList(p, 'Gift for Sara');
  await p.locator('#collectCard .cc-amt', { hasText: '430 SAR' }).waitFor();
  await p.click('#homeBtn');
  await p.locator('.home-row', { hasText: 'Gift for Sara' }).filter({ hasText: '430 SAR collected of 450 SAR' }).first().waitFor();
  // delete a person
  await switchList(p, 'Gift for Sara');
  await payer(p, 'Huda').click(); await p.click('#colDel');
  await p.locator('#collectCard .cc-amt', { hasText: '280 SAR' }).waitFor();
  await close(p);
});

test('COLLECT-02 collect money shared: an editor picks themself, the owner is told, view only cannot add', async () => {
  const owner = await person('Rana Khaled'), ed = await person('Faisal Khaled'), viewer = await person('Dana Khaled');
  await newCollect(owner, 'Trip fund', { currency: 'SAR' });
  await share(owner, ed.email, { role: 'edit' }); await closeShare(owner);
  await share(owner, viewer.email, { role: 'view' }); await closeShare(owner);
  await ed.reload(); await openShared(ed, 'Rana', 'Trip fund');
  await ed.locator('#addPayerBtn').waitFor();
  // the people sharing it are chips; picking one fills the name
  await ed.click('#addPayerBtn');
  await ed.locator('#colPeople .chip', { hasText: 'Rana Khaled' }).waitFor();
  await ed.locator('#colPeople .chip', { hasText: 'You' }).click();
  assert.equal(await ed.inputValue('#colName'), 'Faisal Khaled');
  await ed.fill('#colAmount', '200'); await ed.click('#colHow .chip[data-method="bank"]'); await pickBank(ed, 'colBank', 'SNB'); await pickBank(ed, 'colToBank', 'Albilad');
  await ed.click('#colSave');
  await payer(ed, 'Faisal Khaled').locator('.col-how-line', { hasText: '🏦 Saudi National Bank (SNB) → Bank Albilad' }).waitFor();
  // the owner sees it and is told
  await owner.reload(); await switchList(owner, 'Trip fund');
  await payer(owner, 'Faisal Khaled').waitFor();
  await owner.click('#bellBtn');
  await owner.locator('#inboxSheet', { hasText: /Faisal Khaled added Faisal Khaled \(200\) to 💵 Trip fund/ }).waitFor();
  // view only: no Add person, no Paid buttons
  await viewer.reload(); await openShared(viewer, 'Rana', 'Trip fund');
  await payer(viewer, 'Faisal Khaled').waitFor();
  assert.equal(await viewer.locator('#addPayerBtn, .col-mark').count(), 0);
  await close(owner, ed, viewer);
});

test('COLLECT-03 Arabic: the money collection reads right to left', async () => {
  const p = await person('نورة علي', { lang: 'ar' });
  await newCollect(p, 'هدية', { goal: '300' });
  await addPayer(p, 'خالد', '100', { how: 'bank', bank: 'الأهلي', toBank: 'الراجحي' });
  await addPayer(p, 'سلمى', '50', { paid: false });
  await p.locator('#collectCard', { hasText: 'تم جمعه' }).waitFor();
  assert.match(await text(p, '#collectWays'), /🏦 مصرف الراجحي/);
  assert.match(await text(p, '#collectPaid'), /البنك الأهلي السعودي ← مصرف الراجحي/);
  assert.match(await text(p, '#collectWaiting'), /لم يدفعوا بعد/);
  assert.equal(await p.getAttribute('html', 'dir'), 'rtl');
  await close(p);
});

// ---- savings circle (v158): everyone pays each round and one person takes the pot, in turn ----
async function newCircle(p, name, each, { currency = '', every = 'month', day = '2027-01-31', people = [] } = {}){
  await openNew(p); await p.click('#newCircleBtn');
  await p.fill('#lName', name); await p.fill('#lEach', each); if (currency) await p.fill('#lCurrency', currency);
  await p.click(`.every-pick .chip[data-every="${every}"]`); await p.fill('#lStartDay', day);
  await p.click('#lSave'); await p.locator('#addMemberBtn').waitFor();
  for (const n of people) await addMember(p, n);
}
async function addMember(p, name){
  await p.click('#addMemberBtn'); await p.locator('#cirSheet:not(.hidden)').waitFor();
  await p.fill('#cirName', name); await p.click('#cirSave');
  await p.locator('#circleTurns .ci-turn', { hasText: name }).waitFor();
}
const turnsOf = p => p.locator('#circleTurns .ci-turn .sx-body > b').allInnerTexts();
const payRow = (p, name) => p.locator('#main .ci-pay').filter({ hasText: name }).first();
// the pot can be handed over only when everybody has paid the round
async function payAll(p){ for (let n = await p.locator('#circleWaiting .col-mark').count(); n > 0; n--){ await p.locator('#circleWaiting .col-mark').first().click(); await p.waitForFunction(k => document.querySelectorAll('#circleWaiting .col-mark').length === k, n - 1); } }

test('CIRCLE-01 savings circle: add people, move turns, start, tick payments, hand over the pot round by round', async () => {
  const p = await person('Maha Fahad');
  await openNew(p); await p.click('#newCircleBtn');
  assert.equal(await p.locator('#lLimit, .type-pick').count(), 0);
  await p.fill('#lName', 'Family circle'); await p.click('#lSave');
  await p.locator('#listSheet .lerr', { hasText: 'Enter what each person pays' }).waitFor();
  await p.fill('#lEach', '1000'); await p.fill('#lCurrency', 'SAR'); await p.fill('#lStartDay', '2027-01-31'); await p.click('#lSave');
  await p.locator('#main .empty', { hasText: 'Nobody added yet' }).waitFor();
  assert.equal(await p.locator('#mTick:visible, #mHist:visible, #addbar:visible, header .progress:visible').count(), 0);
  await addMember(p, 'Amr'); assert.equal(await p.locator('#circleStart').isDisabled(), true);
  await addMember(p, 'Huda'); await addMember(p, 'Omar');
  // the year shows only when it is not the current one
  assert.match(await text(p, '#circleCard'), /3,000 SAR\s*3 people × 1,000 SAR[\s\S]*Every month, 31 Jan( 2027)? to 31 Mar( 2027)?/);
  assert.match(await text(p, '#circleTurns'), /Amr\s*31 Jan( 2027)?[\s\S]*Huda\s*28 Feb( 2027)?/);
  // move Omar to the first turn; draw lots keeps everyone
  await p.locator('.ci-turn', { hasText: 'Omar' }).click(); await p.selectOption('#cirTurn', '1'); await p.click('#cirSave');
  await p.locator('.ci-turn').first().filter({ hasText: 'Omar' }).waitFor();
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Huda']);
  await p.click('#circleDraw'); assert.deepEqual((await turnsOf(p)).sort(), ['Amr', 'Huda', 'Omar']);
  for (const [n, k] of [['Omar', '1'], ['Amr', '2']]){ await p.locator('.ci-turn', { hasText: n }).click(); await p.selectOption('#cirTurn', k); await p.click('#cirSave'); }
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Huda']);
  // started: nobody can be added or deleted; before a payment it can be opened again
  await p.click('#circleStart'); await p.locator('#circleCard[data-round="1"]', { hasText: 'Omar receives' }).waitFor();
  assert.equal(await p.locator('#addMemberBtn, #circleDraw').count(), 0);
  await p.locator('.ci-turn', { hasText: 'Huda' }).click();
  assert.equal(await p.locator('#cirDel:visible').count(), 0); await p.click('#cirReopen');
  await p.locator('#addMemberBtn').waitFor(); await p.click('#circleStart');
  // round 1: until everybody has paid, the button is off and says who is missing
  assert.equal(await p.locator('#circleGive').isDisabled(), true);
  assert.match(await text(p, '#circleWait'), /once everyone has paid\. Still to pay: Omar, Amr, Huda\./);
  await payRow(p, 'Omar').locator('.col-mark').click(); await payRow(p, 'Amr').locator('.col-mark').click(); await payRow(p, 'Huda').locator('.col-mark').click();
  await p.locator('#circleCard .cc-goal', { hasText: '3,000 SAR in · 3 of 3 paid' }).waitFor();
  await payRow(p, 'Huda').locator('.ci-unpay').click();
  await p.locator('#circleCard .cc-goal', { hasText: '2,000 SAR in · 2 of 3 paid' }).waitFor();
  assert.match(await text(p, '#circleWaiting'), /Still to pay · 1[\s\S]*Huda/);
  assert.equal(await p.locator('#circleGive').isDisabled(), true); assert.match(await text(p, '#circleWait'), /Still to pay: Huda\./);
  await payRow(p, 'Huda').locator('.col-mark').click(); assert.equal(await p.locator('#circleWait').count(), 0);
  await p.click('#circleGive');
  await p.locator('#circleCard[data-round="2"]', { hasText: 'Amr receives' }).waitFor();
  // a payment ticked by mistake is taken back after the hand-over: the line leads there
  await p.click('#circlePrev'); await payRow(p, 'Huda').locator('.ci-unpay').click(); await p.click('#circleNext');
  await p.locator('#circleLate', { hasText: 'Huda (1)' }).click();
  await p.locator('#circleCard[data-round="1"]', { hasText: 'Received on' }).waitFor();
  await payRow(p, 'Huda').locator('.col-mark').click();
  await p.click('#circleNext'); await p.locator('#circleCard[data-round="2"]').waitFor();
  assert.equal(await p.locator('#circleLate').count(), 0);
  // undo the hand-over, then again; it all stays after a reload, and My pocket shows the round
  await p.click('#circlePrev'); await p.click('#circleUndo'); await p.locator('#circleGive', { hasText: 'Omar received the pot' }).click();
  await p.reload(); await switchList(p, 'Family circle');
  await p.locator('#circleCard[data-round="2"]', { hasText: 'Amr receives' }).waitFor();
  await p.click('#homeBtn');
  await p.locator('.home-row', { hasText: 'Family circle' }).filter({ hasText: 'Round 2 of 3 · Amr receives' }).first().waitFor();
  await switchList(p, 'Family circle');
  await payAll(p); await p.click('#circleGive'); await p.locator('#circleCard[data-round="3"]').waitFor(); await payAll(p); await p.click('#circleGive');
  await p.locator('.ci-done', { hasText: 'All 3 rounds are done' }).waitFor();
  await close(p);
});

test('CIRCLE-02 savings circle shared: an editor marks payments, the owner is told, view only just looks', async () => {
  const owner = await person('Rana Khaled'), ed = await person('Faisal Khaled'), viewer = await person('Dana Khaled');
  await newCircle(owner, 'Office circle', '500', { currency: 'SAR', every: '2weeks', people: ['Rana', 'Lina'] });
  await share(owner, ed.email, { role: 'edit' }); await closeShare(owner);
  await share(owner, viewer.email, { role: 'view' }); await closeShare(owner);
  await ed.reload(); await openShared(ed, 'Rana', 'Office circle');
  await ed.click('#addMemberBtn'); await ed.locator('#cirPeople .chip', { hasText: 'You' }).click();
  assert.equal(await ed.inputValue('#cirName'), 'Faisal Khaled'); await ed.click('#cirSave');
  await ed.locator('.ci-turn', { hasText: 'Faisal Khaled (You)' }).waitFor();
  await ed.click('#circleStart'); await payRow(ed, 'Lina').locator('.col-mark').click(); await payAll(ed); await ed.click('#circleGive');
  await owner.reload(); await switchList(owner, 'Office circle');
  await owner.locator('#circleCard[data-round="2"]').waitFor();
  await owner.click('#bellBtn');
  await owner.locator('#inboxSheet', { hasText: /Faisal Khaled marked that Rana received the pot in 🪙 Office circle/ }).waitFor();
  assert.match(await text(owner, '#inboxSheet'), /marked Lina \(500\), .*as paid/);
  await viewer.reload(); await openShared(viewer, 'Rana', 'Office circle');
  await viewer.locator('#circleCard[data-round="2"]').waitFor();
  assert.equal(await viewer.locator('.col-mark, .ci-unpay, #circleGive, #circleUndo, #addMemberBtn').count(), 0);
  await close(owner, ed, viewer);
});

test('CIRCLE-03 Arabic: the savings circle reads right to left', async () => {
  const p = await person('نورة علي', { lang: 'ar' });
  await newCircle(p, 'جمعية العائلة', '1000', { people: ['خالد', 'سلمى'] });
  await p.locator('#circleCard', { hasText: 'قيمة كل دور' }).waitFor();
  await p.click('#circleStart'); await p.locator('#circleCard', { hasText: 'الدور 1 من 2' }).waitFor();
  assert.match(await text(p, '#circleCard'), /المستلم: خالد/); assert.match(await text(p, '#circleWaiting'), /لم يدفعوا بعد/);
  assert.equal(await p.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await close(p);
});

const leaving = async (p, name) => { await p.locator('.ci-turn', { hasText: name }).click(); await p.click('#cirLeave'); await p.locator('#leaveSheet:not(.hidden)').waitFor(); };

test('CIRCLE-05 savings circle: someone leaves before their turn, gets their payments back, and the rounds close up', async () => {
  const p = await person('Maha Fahad');
  await newCircle(p, 'Family circle', '1000', { currency: 'SAR', people: ['Omar', 'Amr', 'Huda', 'Lina'] });
  await p.click('#circleStart');
  for (const n of ['Omar', 'Amr', 'Huda', 'Lina']) await payRow(p, n).locator('.col-mark').click();
  await p.click('#circleGive'); await p.locator('#circleCard[data-round="2"]').waitFor();
  await payRow(p, 'Huda').locator('.col-mark').click();
  await leaving(p, 'Huda');
  assert.match(await text(p, '#leaveSheet'), /Huda is leaving[\s\S]*has paid 2,000 SAR and hasn’t received[\s\S]*pay Huda back 2,000 SAR[\s\S]*3 rounds of 3,000 SAR[\s\S]*gives back 1,000 SAR each: Omar[\s\S]*1,000 SAR comes back from the money/);
  await p.click('#lvGo');
  await p.locator('#circleCard', { hasText: 'Round 2 of 3' }).waitFor();
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Lina']);
  assert.match(await text(p, '#circleLeft'), /People who left[\s\S]*Huda[\s\S]*Gets back 2,000 SAR[\s\S]*1,000 SAR/);
  // a mistake can be undone, with the same turn; then she leaves after all
  await p.click('#circleLeft .ci-return'); await p.locator('#circleCard', { hasText: 'Round 2 of 4' }).waitFor();
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Huda', 'Lina']);
  await leaving(p, 'Huda'); await p.click('#lvGo');
  for (const from of ['pot', '']) await p.locator(from ? `.ci-back[data-from="${from}"] .sw-settle` : '.ci-back:not(.done) .sw-settle').click();
  await p.locator('#circleLeft', { hasText: 'Got back all 2,000 SAR' }).waitFor();
  assert.equal(await p.locator('#circleLeft .ci-return').count(), 0);
  await p.reload(); await switchList(p, 'Family circle');
  await p.locator('#circleLeft', { hasText: 'Got back all 2,000 SAR' }).waitFor();
  await payAll(p); await p.click('#circleGive'); await p.locator('#circleCard[data-round="3"]').waitFor(); await payAll(p); await p.click('#circleGive');
  await p.locator('.ci-done', { hasText: 'All 3 rounds are done' }).waitFor();
  await close(p);
});

test('CIRCLE-06 savings circle: leaving after receiving the pot still owes the rest, a paid-up leaver comes off the pots to come, and a new person can take a place', async () => {
  const p = await person('Maha Fahad');
  await newCircle(p, 'Office circle', '500', { currency: 'SAR', people: ['Omar', 'Amr', 'Lina'] });
  await p.click('#circleStart');
  for (const n of ['Omar', 'Amr', 'Lina']) await payRow(p, n).locator('.col-mark').click();
  await p.click('#circleGive'); await p.locator('#circleCard[data-round="2"]').waitFor();
  // on a small phone the form scrolls and its title stays on the screen
  const size = p.viewportSize(); await p.setViewportSize({ width: 375, height: 553 });
  await leaving(p, 'Omar'); assert.ok(await p.evaluate(() => document.querySelector('#leaveSheet .box').getBoundingClientRect().top >= 0)); await p.setViewportSize(size);
  assert.match(await text(p, '#leaveSheet'), /already received the pot[\s\S]*Omar gives them 1,000 SAR[\s\S]*still owes 1,000 SAR for 2 rounds/);
  await p.click('#lvGo');
  await p.locator('#circleLeft', { hasText: 'Still owes 1,000 SAR for 2 rounds' }).waitFor();
  await payRow(p, 'Omar').filter({ hasText: 'Left, still owes this' }).waitFor();
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Lina']);
  await p.click('#circleLeft .ci-rest'); await p.locator('#circleLeft', { hasText: 'Everything is paid' }).waitFor();
  // he paid the others himself: this pot is one share less, and he is not in its lists
  assert.match(await text(p, '#circleCard'), /1,000 SAR\s*0 SAR in · 0 of 2 paid\s*Omar left and already paid 500 SAR/);
  assert.equal(await p.locator('.ci-pay[data-id]', { hasText: 'Omar' }).count(), 0);
  await p.click('#circlePrev'); await p.locator('#circleCard', { hasText: '1,500 SAR in · 3 of 3 paid' }).waitFor(); await p.click('#circleNext');
  // Sami takes Lina's place
  await leaving(p, 'Lina'); await p.click('#lvTake'); await p.locator('#status', { hasText: 'name' }).waitFor();
  await p.fill('#lvName', 'Sami'); await p.click('#lvTake');
  await p.locator('.ci-turn', { hasText: 'Took over from Lina' }).waitFor();
  await p.reload(); await switchList(p, 'Office circle');
  await p.locator('.ci-turn', { hasText: 'Took over from Lina' }).waitFor(); assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Sami']);
  await p.locator('#circleLeft', { hasText: 'Everything is paid' }).waitFor();
  await close(p);
});

test('CIRCLE-08 savings circle: someone joins after the start, takes an open turn and catches up on earlier rounds', async () => {
  const p = await person('Maha Fahad');
  await newCircle(p, 'Family circle', '1000', { currency: 'SAR', people: ['Omar', 'Amr', 'Lina'] });
  await p.click('#circleStart');
  for (const r of ['2', '3']){
    for (const n of ['Omar', 'Amr', 'Lina']) await payRow(p, n).locator('.col-mark').click();
    await p.click('#circleGive'); await p.locator(`#circleCard[data-round="${r}"]`).waitFor();
  }
  // added by mistake: gone again, with the round
  await p.click('#addLateBtn'); await p.fill('#cirName', 'Oops'); await p.click('#cirSave'); await p.locator('#circleCard', { hasText: 'Round 3 of 4' }).waitFor();
  await p.locator('.ci-turn', { hasText: 'Oops' }).click(); await p.click('#cirDel'); await p.locator('#circleCard', { hasText: 'Round 3 of 3' }).waitFor();
  await p.click('#addLateBtn');
  assert.match(await text(p, '#cirJoin'), /4 rounds of 4,000 SAR[\s\S]*also pays 2,000 SAR for the rounds already over: 1,000 SAR each to Omar, Amr/);
  assert.deepEqual(await p.locator('#cirTurn option').evaluateAll(o => o.map(x => x.value)), ['3', '4']);
  await p.fill('#cirName', 'Sami'); await p.selectOption('#cirTurn', '3'); await p.click('#cirSave');
  await p.locator('#circleCard', { hasText: 'Sami receives' }).filter({ hasText: '4,000 SAR' }).waitFor();
  assert.deepEqual(await turnsOf(p), ['Omar', 'Amr', 'Sami', 'Lina']);
  assert.match(await text(p, '#circleJoined'), /Catching up[\s\S]*Joined in round 3[\s\S]*Still to pay 2,000 SAR[\s\S]*1,000 SAR to Omar[\s\S]*1,000 SAR to Amr/);
  await p.locator('.ci-back[data-round="1"] .sw-settle').click(); await p.locator('#circleJoined', { hasText: 'Still to pay 1,000 SAR' }).waitFor();
  await p.reload(); await switchList(p, 'Family circle');
  await p.locator('#circleJoined', { hasText: 'Still to pay 1,000 SAR' }).waitFor();
  await p.locator('.ci-back[data-round="2"] .sw-settle').click(); await p.locator('#circleJoined').waitFor({ state: 'detached' });
  assert.equal(await p.locator('#circleLate').count(), 0);
  await payAll(p); await p.click('#circleGive'); await p.locator('#circleCard[data-round="4"]', { hasText: 'Lina receives' }).waitFor(); await payAll(p); await p.click('#circleGive');
  await p.locator('.ci-done', { hasText: 'All 4 rounds are done' }).waitFor(); assert.equal(await p.locator('#addLateBtn').count(), 0);
  await close(p);
});

test('CIRCLE-09 the savings circle form fits an iPhone: the date stays inside, the note has room, and a tall form scrolls', async () => {
  const p = await person('Maha Fahad');
  await newCircle(p, 'Company ROSCA', '2000', { currency: 'SAR', people: ['Omar', 'Amr'] });
  await p.click('#circleStart');
  // Safari on iPhone adds a date field's padding and border to its width; this makes Chromium do the same
  await p.addStyleTag({ content: 'input[type=date]{box-sizing:content-box!important}' });
  await p.setViewportSize({ width: 393, height: 660 });
  await p.click('#editListBtn'); await p.locator('#lStartDay').waitFor();
  const m = await p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect(), box = document.querySelector('#listSheet .box');
    return { box: r('#listSheet .box').top, wide: box.scrollWidth - box.clientWidth, name: r('#lName'), date: r('#listSheet .date-box'), day: r('#lStartDay'), amount: r('#lEach'), note: r('.bf-note'), chip: r('.every-pick .chip') };
  });
  assert.ok(m.box >= 0); assert.equal(m.wide, 0);
  assert.equal(m.date.left, m.name.left); assert.equal(m.date.right, m.name.right); assert.ok(m.day.right <= m.date.right);
  assert.ok(m.note.top - m.amount.bottom >= 6); assert.ok(Math.abs(m.chip.left - m.name.left) < 1);
  // choosing an icon further down keeps the place in the form
  await p.evaluate(() => { document.querySelector('#listSheet .box').scrollTop = 9999; });
  const at = await p.evaluate(() => document.querySelector('#listSheet .box').scrollTop); assert.ok(at > 0);
  await p.locator('#listSheet .icon-pick .chip').first().click();
  assert.ok(Math.abs(await p.evaluate(() => document.querySelector('#listSheet .box').scrollTop) - at) < 3);
  await close(p);
});
