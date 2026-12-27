// Browser tests for the admin page (admin/index.html). Start the server with an admin:
//   cd server && Auth__AttemptsPerMinute=1000 Admin__Emails=admin@example.com dotnet run
//   npm run test:e2e
// ADMIN_EMAIL changes which account the tests use as the admin (it must be in Admin__Emails).
// Case ids match the "Tickwise — Test Cases" list, tests/TEST-CASES.md (re-write it with node tools/test-cases.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, BASE, phone, register, sleep } from '../../tools/demo-video/app-harness.js';

const ADMIN = process.env.ADMIN_EMAIL || 'admin@example.com';
let browser;
before(async () => {
  const ok = await fetch(BASE + '/').then(r => r.ok).catch(() => false);
  if (!ok) throw new Error(`No app at ${BASE}. Start it first: cd server && Auth__AttemptsPerMinute=1000 Admin__Emails=${ADMIN} dotnet run`);
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); });

const run = Date.now().toString(36);
let n = 0;
const email = who => `${who}.${run}.${++n}@example.com`;
const close = async (...ps) => { for (const p of ps) await p.context().close(); };
// the + New menu: the tab-row button, or the big Create button when there is nothing yet
const openNew = p => p.locator('#newBtn:visible, #createFirstList:visible').first().click();

// the admin account is the same in every test: made once, signed in after that
async function adminSession(){
  const post = (path, body) => fetch(`${BASE}/api/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let r = await post('signin', { email: ADMIN, password: 'secret123' });
  if (!r.ok) r = await post('register', { email: ADMIN, password: 'secret123', name: 'Admin Person', termsVersion: '2026-12-26' });
  assert.ok(r.ok, 'could not sign in as ' + ADMIN);
  return r.json();
}
async function adminPhone(opts){
  const { token, user } = await adminSession();
  const p = await phone(browser, opts);
  await p.context().addInitScript(([t, u]) => { localStorage.setItem('sl.token', t); localStorage.setItem('sl.user', u); }, [token, JSON.stringify(user)]);
  return p;
}
async function person(name){
  const p = await phone(browser); const mail = email(name.split(' ')[0].toLowerCase());
  await p.goto(BASE + '/'); await register(p, name, mail);
  return Object.assign(p, { email: mail });
}
const row = (p, mail) => p.locator('#people .person', { hasText: mail });
// a text in the Texts tab, and an admin in the Admins tab, by their exact key / email
const textRow = (p, key) => p.locator('#texts-list .xrow').filter({ has: p.locator('.xkey .ltr', { hasText: new RegExp('^' + key + '$') }) });
const adminRow = (p, mail) => p.locator('#admins .arow').filter({ has: p.locator('.em', { hasText: new RegExp('^' + mail.replace(/[.+]/g, '\\$&') + '$') }) });
// opens the People tab, finds the person and opens their panel
async function openPerson(p, mail){
  await p.click('#tab-people'); await p.fill('#q', mail); await row(p, mail).waitFor();
  await row(p, mail).locator('.prow').click(); await p.locator('#drawer:not([hidden])').waitFor();
  return p.locator('#drawer');
}

test('ADM-01 the Admin item shows in the user menu only for admins; others are turned away from the page', async () => {
  const sam = await person('Sam Reed');
  await sam.click('#userBtn');
  assert.equal(await sam.locator('#uAdmin').count(), 0);
  // note every moment the admin parts are on screen, from the very first paint, through a load and a refresh
  await sam.context().addInitScript(() => {
    window.__shown = 0;
    const check = () => { const b = document.getElementById('body'); if (b && !b.hidden) window.__shown++; };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true });
  });
  for (const go of [() => sam.goto(BASE + '/admin/'), () => sam.reload()]){
    await go();
    await sam.locator('#gate', { hasText: 'is not an admin' }).waitFor();
    assert.equal(await sam.evaluate(() => window.__shown), 0, 'the admin parts showed before the not-an-admin message');
    assert.equal(await sam.locator('#refresh').isVisible(), false);
  }

  const anon = await phone(browser); await anon.goto(BASE + '/admin/');
  await anon.locator('#gate', { hasText: 'Sign in to the app first' }).waitFor();

  const a = await adminPhone(); await a.goto(BASE + '/');
  await a.click('#userBtn'); await a.click('#uAdmin');
  await a.waitForURL(/\/admin\/$/);
  await a.locator('#tiles .tile').first().waitFor();
  // people active, new accounts, changes and sharing: each says what it counts
  assert.equal(await a.locator('#tiles .tile').count(), 4);
  assert.equal(await a.locator('#tiles .tile .x:not(:empty)').count(), 4);
  // lists, notebooks, budgets, split costs, weight trackers, money collections, savings circles, contacts, reminders: how many, what is in them, what it is
  assert.equal(await a.locator('#content tbody tr').count(), 9);
  assert.equal(await a.locator('#content tbody td:empty').count(), 0);
  // the newer features: archived, photos, due dates, assigned, repeating, units, templates, phone notifications
  assert.equal(await a.locator('#features tbody tr').count(), 8);
  assert.match(await a.locator('#tiles').innerText(), /Split costs[\s\S]*Features in use[\s\S]*phone notifications on/i);
  assert.equal(await a.locator('#chart .bars i').count(), 30);
  await a.click('#chart .seg button[data-m=changes]');
  assert.equal(await a.locator('#chart .bars i').count(), 30);
  await close(sam, anon, a);
});

test('ADM-02 numbers and the people list show a new person with their lists and budgets', async () => {
  const p = await person('Lina Haddad');
  // new accounts start with no lists: make one first
  await openNew(p); await p.click('#newListBtn'); await p.fill('#lName', 'Groceries'); await p.click('#lSave');
  await p.locator('.ltab.on', { hasText: 'Groceries' }).waitFor();
  await p.fill('#addInput', 'bread'); await p.press('#addInput', 'Enter'); await sleep(300);
  // and a budget with two amounts: counted as a budget, not as a list with items
  await openNew(p); await p.click('#newBudgetBtn'); await p.fill('#lName', 'Pocket money'); await p.click('#lSave');
  await p.locator('#addAmount:not(.hidden)').waitFor();
  for (const x of ['Coffee 12', 'Bus 4']){ await p.fill('#addInput', x); await p.press('#addInput', 'Enter'); await sleep(300); }
  await p.locator('#main .item.entry').nth(1).waitFor();
  const a = await adminPhone(); await a.goto(BASE + '/admin/');
  const dr = await openPerson(a, p.email);
  const facts = await dr.locator('.counts').first().innerText();
  assert.match(facts, /1\s*Lists/); assert.match(facts, /1\s*Items/); assert.match(facts, /1\s*Budgets/); assert.match(facts, /0\s*Split costs/);
  assert.match(await dr.locator('.counts').nth(1).innerText(), /0\s*Archived[\s\S]*0\s*Photos/);
  assert.match(await dr.locator('.facts').innerText(), /Phone notifications\s*Off/);
  assert.ok(Number(await dr.locator('.facts dd').nth(2).innerText()) >= 4, 'list, item, budget and two amounts are changes');
  await dr.locator('.x-btn').click();
  await a.click('#tab-overview');
  const tiles = await a.locator('#tiles').innerText();
  assert.match(tiles, /People active this week\s*\d+ of \d+/); assert.match(tiles, /Budgets\s*\d+\s*\d+ amounts?/);
  assert.match(tiles, /Changes saved this week/);
  await close(p, a);
});

test('ADM-03 ban signs the person out and they see why at sign-in; unban lets them back', async () => {
  const p = await person('Omar Nasser');
  const a = await adminPhone(); await a.goto(BASE + '/admin/');
  const dr = await openPerson(a, p.email);
  await dr.getByRole('button', { name: 'Ban', exact: true }).click();
  await a.fill('#shIn', 'spam'); await a.click('#shGo');
  await a.locator('#toast', { hasText: 'is banned' }).waitFor();
  await row(a, p.email).locator('.tag.ban').waitFor();
  assert.match(await dr.locator('.banbox').innerText(), /spam/);
  assert.match(await a.locator('#log').textContent(), /Banned/);
  // the Banned filter finds them
  await a.keyboard.press('Escape'); await dr.waitFor({ state: 'hidden' });
  await a.fill('#q', ''); await a.click('.chip[data-f=banned]');
  await row(a, p.email).locator('.prow').click(); await dr.waitFor();

  // their open app finds the session gone and goes back to the welcome screen
  await p.reload(); await p.locator('#auth:not(.hidden)').waitFor();
  await p.click('#heroCta');
  if ((await p.locator('#aGo').innerText()).trim() !== 'Sign in') await p.click('#aSwitch .linkbtn');
  await p.fill('#aEmail', p.email); await p.fill('#aPass', 'secret123'); await p.click('#aGo');
  await p.locator('#aErr', { hasText: /suspended/ }).waitFor();

  await dr.getByRole('button', { name: 'Unban' }).click();
  await a.locator('#toast', { hasText: 'can sign in again' }).waitFor();
  await p.click('#aGo');
  await p.locator('#auth.hidden').waitFor({ state: 'attached' });
  await close(p, a);
});

test('ADM-04 delete asks for the email, then the account and its lists are gone', async () => {
  const p = await person('Hana Aziz');
  const a = await adminPhone(); await a.goto(BASE + '/admin/');
  const dr = await openPerson(a, p.email);
  await dr.getByRole('button', { name: 'Delete', exact: true }).click();
  assert.equal(await a.locator('#shGo').isDisabled(), true);
  await a.fill('#shIn', 'not-their@email.com');
  assert.equal(await a.locator('#shGo').isDisabled(), true);
  await a.fill('#shIn', p.email.toUpperCase());
  await a.click('#shGo');
  await a.locator('#toast', { hasText: 'account was deleted' }).waitFor();
  await a.locator('#people', { hasText: 'Nobody matches' }).waitFor();
  assert.equal(await a.locator('#drawer').isVisible(), false);
  assert.match(await a.locator('#log').textContent(), /Deleted the account of/);
  // signed out: the app may notice first and reload by itself, which cancels this reload; either way it ends on the sign-in screen
  await p.reload().catch(() => {}); await p.locator('#auth:not(.hidden)').waitFor();
  await close(p, a);
});

test('ADM-05 admins can’t ban or delete themselves; the page works in Arabic', async () => {
  const a = await adminPhone({ lang: 'ar' }); await a.goto(BASE + '/admin/');
  assert.equal(await a.getAttribute('html', 'dir'), 'rtl');
  await a.locator('h1', { hasText: 'نظرة عامة' }).waitFor();
  const dr = await openPerson(a, ADMIN);
  await dr.locator('.note').waitFor();
  assert.equal(await dr.locator('.act-row').count(), 0);
  await close(a);
});

// puts a text back to its original wording (so a failed run can't leave the app changed)
async function resetText(page, key){
  const { token } = await adminSession();
  const h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  const all = await (await fetch(`${BASE}/api/admin/texts`, { headers: h })).json();
  const e = all.pages.find(x => x.page === page).texts.find(x => x.key === key);
  if (e.en !== e.defaultEn || e.ar !== e.defaultAr)
    await fetch(`${BASE}/api/admin/texts`, { method: 'POST', headers: h, body: JSON.stringify({ page, key, en: e.defaultEn, ar: e.defaultAr }) });
}

test('ADM-06 an admin changes a text in the Texts tab, visitors see it, and it goes back to the original', async t => {
  await resetText('app', 'getStarted');
  t.after(() => resetText('app', 'getStarted'));
  const a = await adminPhone(); await a.goto(BASE + '/admin/#texts');
  await a.locator('#texts-list .xrow').first().waitFor();
  assert.ok(await a.locator('#xChips .chip').count() >= 7);
  // long lists come in pages of 50
  assert.match(await a.locator('#xRange').textContent(), /^1–50 of /);
  await a.click('#xNext');
  assert.match(await a.locator('#xRange').textContent(), /^51–100 of /);
  assert.equal(await a.locator('#texts-list .xrow').count(), 50);
  await a.fill('#xq', 'getStarted');
  const row = textRow(a, 'getStarted');
  await a.waitForFunction(() => document.querySelectorAll('#texts-list .xrow').length === 1);
  await row.waitFor();
  // the counts follow the search, and one page needs no pager
  assert.equal((await a.locator('#xChips .chip[data-x="all"] .n').textContent()).trim(), '1');
  assert.equal((await a.locator('#xChips .chip[data-x="site"] .n').textContent()).trim(), '0');
  assert.equal(await a.locator('#xRange').count(), 0);
  await row.click();
  const en = a.locator('#xEnIn'), ar = a.locator('#xArIn');
  const was = await en.inputValue();
  assert.equal(was, 'Get started — it’s free');
  assert.equal(await ar.getAttribute('dir'), 'rtl');
  await en.fill('Start now — free');
  await a.click('#xGo');
  await a.locator('.sheet').waitFor({ state: 'detached' });
  await row.locator('.tag').waitFor();

  const v = await phone(browser); await v.goto(BASE + '/');
  assert.equal((await v.locator('[data-i18n="getStarted"]').first().textContent()).trim(), 'Start now — free');

  // a text the app fills in must keep its {name}
  await a.fill('#xq', 'addedBy');
  await textRow(a, 'addedBy').click();
  await a.locator('#xEnIn').fill('Added by someone');
  await a.click('#xGo');
  await a.locator('#xErr', { hasText: '{name}' }).waitFor();
  await a.click('#xNo');

  // back to the original
  await a.fill('#xq', 'getStarted');
  await row.click(); await a.click('#xReset');
  await a.locator('.sheet').waitFor({ state: 'detached' });
  assert.equal(await row.locator('.tag').count(), 0);
  await v.reload();
  assert.equal((await v.locator('[data-i18n="getStarted"]').first().textContent()).trim(), was);
  await close(a, v);
});

test('ADM-07 a super admin adds an admin who can then open the page, and removes them again', async () => {
  const sam = await person('Sam Helper');
  const a = await adminPhone(); await a.goto(BASE + '/admin/#admins');
  await adminRow(a, ADMIN).locator('.tag', { hasText: 'Super admin' }).waitFor();
  await a.fill('#addAdminIn', 'not-an-email'); await a.click('#addAdminGo');
  await a.locator('#addAdminErr', { hasText: 'valid email' }).waitFor();
  await a.fill('#addAdminIn', sam.email); await a.click('#addAdminGo');
  await adminRow(a, sam.email).waitFor();

  await sam.goto(BASE + '/admin/#admins');
  await adminRow(sam, ADMIN).waitFor();
  assert.match(await sam.locator('#adminAdd').textContent(), /Only a super admin/);
  assert.equal(await sam.locator('#admins [data-rm]').count(), 0);

  await adminRow(a, sam.email).locator('[data-rm]').click();
  await a.fill('#shIn', sam.email); await a.click('#shGo');
  await adminRow(a, sam.email).waitFor({ state: 'detached' });
  await a.click('#tab-log');
  await a.locator('#log .entry', { hasText: sam.email }).first().waitFor();

  await sam.reload();
  await sam.locator('#gate', { hasText: 'not an admin' }).waitFor();
  await close(a, sam);
});

// signs in from the welcome screen; resolves true if the app opened, or the error text
async function trySignIn(p, mail, pass){
  await p.reload(); await p.locator('#auth:not(.hidden)').waitFor();
  await p.click('#heroCta');
  if ((await p.locator('#aGo').innerText()).trim() !== 'Sign in') await p.click('#aSwitch .linkbtn');
  await p.fill('#aEmail', mail); await p.fill('#aPass', pass); await p.click('#aGo');
  const r = await Promise.race([
    p.locator('#auth.hidden').waitFor({ state: 'attached' }).then(() => true),
    p.locator('#aErr:not(:empty)').waitFor().then(() => p.locator('#aErr').innerText()),
  ]);
  return r;
}

test('ADM-08 a super admin resets a password (typed, or made and shown once); the person is signed out; other admins don’t see it', async () => {
  const p = await person('Lina Haddad');
  const a = await adminPhone(); await a.goto(BASE + '/admin/');
  let dr = await openPerson(a, p.email);
  await dr.getByRole('button', { name: 'Reset', exact: true }).click();
  // too short
  await a.fill('#pwIn', 'abc'); await a.click('#shGo');
  await a.locator('#shErr', { hasText: '6 characters' }).waitFor();
  // typed
  await a.fill('#pwIn', 'brand-new-1'); await a.click('#shGo');
  await a.locator('#toast', { hasText: 'has a new password' }).waitFor();
  assert.equal(await a.locator('#pwBox').count(), 0);
  // their open app is signed out; the old password no longer works, the new one does
  assert.match(String(await trySignIn(p, p.email, 'secret123')), /password|wrong|incorrect/i);
  assert.equal(await trySignIn(p, p.email, 'brand-new-1'), true);

  // made by the server, shown once with Copy
  await dr.getByRole('button', { name: 'Reset', exact: true }).click();
  await a.click('#shGo');
  const made = (await a.locator('#pwMade').innerText()).trim();
  assert.match(made, /^[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}$/);
  await a.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await a.click('#pwCopy'); await a.locator('#pwCopy', { hasText: 'Copied' }).waitFor();
  assert.equal(await a.evaluate(() => navigator.clipboard.readText()), made);
  await a.click('#shNo'); await a.locator('#pwBox').waitFor({ state: 'detached' });
  assert.equal(await trySignIn(p, p.email, made), true);
  await a.keyboard.press('Escape'); await dr.waitFor({ state: 'hidden' });
  await a.click('#tab-log');
  await a.locator('#log .entry', { hasText: 'Reset the password of' }).first().waitFor();
  assert.doesNotMatch(await a.locator('#log').textContent(), new RegExp(made));

  // an admin who isn't a super admin has no Reset button
  const helper = await person('Rami Helper');
  await a.click('#tab-admins');
  await a.fill('#addAdminIn', helper.email); await a.click('#addAdminGo');
  await adminRow(a, helper.email).waitFor();
  await helper.goto(BASE + '/admin/');
  dr = await openPerson(helper, p.email);
  await dr.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
  assert.equal(await dr.getByRole('button', { name: 'Reset', exact: true }).count(), 0);
  await adminRow(a, helper.email).locator('[data-rm]').click();
  await a.fill('#shIn', helper.email); await a.click('#shGo');
  await adminRow(a, helper.email).waitFor({ state: 'detached' });
  await close(p, a, helper);
});

test('ADM-09 the side menu and Overview say who you are and what you can do; “See who” opens the right people; it fits a phone', async () => {
  const wide = { viewport: { width: 1280, height: 900 } };
  const p = await person('Nour Banned');
  const a = await adminPhone(wide); await a.goto(BASE + '/admin/');
  await a.locator('#me .role.super', { hasText: 'Super admin' }).waitFor();
  assert.match(await a.locator('#me').innerText(), /reset passwords and add or remove admins/);
  // the menu is beside the page, not above it
  const side = await a.locator('.side').boundingBox(), main = await a.locator('main').boundingBox();
  assert.ok(side.x + side.width <= main.x + 1 && side.width < 300, 'the menu is at the side');

  // a banned account shows under "Worth a look", and See who lists it
  const dr = await openPerson(a, p.email);
  await dr.getByRole('button', { name: 'Ban', exact: true }).click(); await a.click('#shGo');
  await a.locator('#toast', { hasText: 'is banned' }).waitFor(); await a.locator('.sheet').waitFor({ state: 'detached' });
  await a.keyboard.press('Escape'); await dr.waitFor({ state: 'hidden' });
  await a.click('#tab-overview');
  assert.match(await a.locator('#recent').innerText(), /Banned Nour Banned[\s\S]*by Admin Person \(Super admin\)/);
  await a.locator('#look [data-see=banned]').click();
  await a.locator('.chip[data-f=banned][aria-pressed=true]').waitFor();
  assert.equal(await a.locator('#q').inputValue(), '');
  await row(a, p.email).waitFor();
  assert.equal(await a.locator('#h1').innerText(), 'People');

  // Add an admin on the Overview goes to the form; the new admin sees what they can't do
  const helper = await person('Dana Helper');
  await a.click('#tab-overview'); await a.click('#goAddAdmin');
  assert.equal(await a.evaluate(() => document.activeElement.id), 'addAdminIn');
  await a.fill('#addAdminIn', helper.email); await a.click('#addAdminGo');
  await adminRow(a, helper.email).waitFor();
  await helper.goto(BASE + '/admin/');
  await helper.locator('#roleTop .role:not(.super)', { hasText: 'Admin' }).waitFor();
  assert.equal(await helper.locator('#goAddAdmin').count(), 0);
  assert.equal(await helper.locator('#adminsCard [data-rm]').count(), 0);
  // on a phone nothing is wider than the screen, on any page of the menu
  for (const tab of ['overview', 'people', 'admins', 'texts', 'log']){
    await helper.click('#tab-' + tab);
    assert.ok(await helper.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab + ' is wider than the phone');
  }
  await helper.click('#tab-admins');
  assert.equal(await helper.locator('#access .yn.no').count(), 2);

  await adminRow(a, helper.email).locator('[data-rm]').click();
  await a.fill('#shIn', helper.email); await a.click('#shGo');
  await adminRow(a, helper.email).waitFor({ state: 'detached' });
  await close(p, a, helper);
});
