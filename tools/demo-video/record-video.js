// Records the demo video for the site (about/demo.mp4 and about/demo-ar.mp4).
//
//   cd server && dotnet run                     # fresh in-memory server on http://localhost:5080
//   node tools/demo-video/record-video.js en                # then restart the server and run: node tools/demo-video/record-video.js ar
//
// Needs Playwright (Chromium) and ffmpeg. The video is a 1280x720 "stage": a caption on one side and the real app,
// running in a phone frame, on the other. A second, hidden browser plays Omar, who edits a shared note live.
// It also writes tools/demo-video/narration-times-<lang>.json: when each step starts, for the narration in about/index.html.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, BASE, offlineAssets, phone, register, openShared, sleep, seedWeighIns, writeRichNote } from './app-harness.js';
import { STEPS, PEOPLE, CONTENT, BRAND, STEP_OF } from './video-script.js';
import { makePhoto } from './demo-photos.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const lang = process.argv[2] === 'ar' ? 'ar' : 'en';
const other = lang === 'ar' ? 'en' : 'ar';
const who = PEOPLE[lang], C = CONTENT[lang];
const outMp4 = path.join(root, 'about', lang === 'ar' ? 'demo-ar.mp4' : 'demo.mp4');
const outPoster = path.join(root, 'about', lang === 'ar' ? 'poster-ar.jpg' : 'poster.jpg');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'demo-'));

const stage = () => `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@600;700;800;900&family=Tajawal:wght@500;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1280px;height:720px;overflow:hidden;background:#F4F1E8;font-family:Nunito,system-ui,sans-serif;color:#14231B}
html[lang=ar] body{font-family:Tajawal,system-ui,sans-serif}
.wrap{display:flex;align-items:center;height:720px;padding:0 64px 0 96px;gap:40px}
html[dir=rtl] .wrap{padding:0 96px 0 64px}
.cap{flex:1;min-width:0}
.brand{display:flex;align-items:center;gap:12px;font-weight:900;letter-spacing:.14em;color:#4338ca;font-size:19px;margin-bottom:14px}
.brand img{width:38px;height:38px;border-radius:9px}
html[lang=ar] .brand{letter-spacing:0;font-size:22px}
.step{font-weight:800;letter-spacing:.14em;color:#8A8577;font-size:15px;margin-bottom:10px;min-height:18px}
html[lang=ar] .step{letter-spacing:0;font-size:18px}
h1{font-size:46px;line-height:1.12;font-weight:900;margin-bottom:16px;max-width:560px}
html[lang=ar] h1{font-size:50px;line-height:1.3}
p{font-size:22px;line-height:1.45;color:#4B5A51;max-width:540px;font-weight:600}
html[lang=ar] p{font-size:25px}
.dots{display:flex;gap:7px;margin-top:26px}
.dots i{width:30px;height:5px;border-radius:3px;background:#DDD7C8}
.dots i.on{background:#4338ca}
.cap>*{transition:opacity .35s}
.cap.fade>*{opacity:0}
.phone{flex:0 0 336px;height:699px;border-radius:46px;background:#171a35;padding:12px;box-shadow:0 30px 70px rgba(20,35,27,.25)}
.screen{width:312px;height:675px;overflow:hidden;border-radius:34px;background:#F6F4EE;position:relative}
iframe{width:390px;height:844px;border:0;transform:scale(.8);transform-origin:0 0;position:absolute;left:0;top:0}
.tap{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(232,163,61,.45);border:3px solid rgba(232,163,61,.9);pointer-events:none;animation:tap .6s ease-out forwards;z-index:9}
@keyframes tap{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.3);opacity:0}}
</style></head><body><div class="wrap">
<div class="cap" id="cap"><div class="brand"><img src="/icons/icon.svg" alt="">${BRAND[lang]}</div><div class="step" id="step"></div><h1 id="h"></h1><p id="p"></p><div class="dots" id="dots"></div></div>
<div class="phone"><div class="screen"><iframe id="app" name="app" src="/"></iframe></div></div>
</div>
<script>
window.setCap=(c)=>{const el=document.getElementById('cap');el.classList.add('fade');setTimeout(()=>{
 document.getElementById('step').textContent=c.step||'';document.getElementById('h').textContent=c.title;document.getElementById('p').textContent=c.line;
 const d=document.getElementById('dots');d.innerHTML='';for(let i=1;i<=c.n;i++){const x=document.createElement('i');if(c.i&&i<=c.i)x.className='on';d.appendChild(x);} if(!c.i)d.innerHTML='';
 el.classList.remove('fade');},c.first?0:350)};
window.tapAt=(x,y)=>{const t=document.createElement('div');t.className='tap';t.style.left=x+'px';t.style.top=y+'px';document.body.appendChild(t);setTimeout(()=>t.remove(),700)};
</script></body></html>`;

const browser = await chromium.launch();

// Omar: a second person, signed up off camera, who edits the shared note later
const omar = await phone(browser, { lang });
await omar.goto(BASE + '/');
await register(omar, who.other, who.otherEmail);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } }, serviceWorkers: 'block', locale: lang === 'ar' ? 'ar-SA' : 'en-GB' });
await offlineAssets(ctx);
await ctx.addInitScript(l => { try { if (!localStorage.getItem('listsLang')) localStorage.setItem('listsLang', l); } catch (e) {} }, lang);
await ctx.route(BASE + '/__stage', r => r.fulfill({ body: stage(), contentType: 'text/html' }));
// the app refuses to be framed (X-Frame-Options: DENY); lift that for this local recording only
await ctx.route(u => u.href.startsWith(BASE) && !u.pathname.startsWith('/__stage'), async r => {
  if (r.request().resourceType() !== 'document') return r.fallback();
  const h = { ...r.request().headers() }; delete h['if-none-match']; delete h['if-modified-since'];
  const res = await r.fetch({ headers: h }); const headers = res.headers(); delete headers['x-frame-options'];
  await r.fulfill({ response: res, headers });
});
const t0 = Date.now();
const page = await ctx.newPage();
page.on('pageerror', e => console.error('page error:', e.message));
await page.goto(BASE + '/__stage');
const app = page.frameLocator('#app');
const frame = () => page.frame({ name: 'app' });
await app.locator('#auth:not(.hidden)').waitFor();
await page.evaluate(() => document.fonts.ready);
await sleep(600);

const cues = [];
const middle = STEPS.filter(s => s.id !== 'intro' && s.id !== 'outro');
let stepStart = 0, startAt = 0;
async function step(id){
  const s = STEPS.find(x => x.id === id), [title, line, said] = s[lang];
  const i = middle.indexOf(s) + 1;
  if (!startAt) startAt = Date.now();
  stepStart = Date.now();
  cues.push([+((stepStart - startAt) / 1000 + 0.3).toFixed(1), said]);
  await page.evaluate(c => window.setCap(c), { title, line, step: i ? STEP_OF[lang](i, middle.length) : '', i, n: middle.length, first: cues.length === 1 });
  return said;
}
// keep each step on screen long enough for its narration
async function hold(said, extra = 0){
  const words = said.split(/\s+/).length;
  const need = words * (lang === 'ar' ? 470 : 400) + 1200 + extra;
  const left = stepStart + need - Date.now();
  if (left > 0) await sleep(left);
}
async function tap(loc, { wait = 500 } = {}){
  try { await loc.waitFor({ timeout: 15000 }); }
  catch (e) { await page.screenshot({ path: path.join(root, 'demo-failed.png') }); throw e; }
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (b) await page.evaluate(([x, y]) => window.tapAt(x, y), [b.x + b.width / 2, b.y + b.height / 2]);
  await sleep(220);
  await loc.click();
  await sleep(wait);
}
const type = (loc, text, delay = 55) => loc.pressSequentially(text, { delay });
const scrollApp = (y) => frame().evaluate(y => window.scrollTo({ top: y, behavior: 'smooth' }), y);

// 1 intro
let said = await step('intro');
await sleep(1500); await scrollApp(260); await hold(said, 300);

// 2 welcome screen, then sign up
said = await step('start');
await scrollApp(900); await sleep(1800); await scrollApp(0); await sleep(900);
await tap(app.locator('#heroCta'), { wait: 700 });
await type(app.locator('#aName'), who.me, 45);
await app.locator('#aEmail').fill(who.meEmail); await sleep(300);
await app.locator('#aPass').fill('secret123'); await app.locator('#aPass2').fill('secret123'); await sleep(300);
await tap(app.locator('#aTerms'), { wait: 400 });
await tap(app.locator('#aGo'));
await app.locator('#auth.hidden').waitFor({ state: 'attached' });
// a new account starts empty: make the first list from the empty screen
await tap(app.locator('#createFirstList'), { wait: 500 });
await tap(app.locator('#newListBtn'), { wait: 400 });
await type(app.locator('#lName'), C.list, 55);
await tap(app.locator('#lSave'), { wait: 700 });
await hold(said);

// 3 add items
said = await step('add');
const add = app.locator('#addInput');
await tap(add, { wait: 200 });
await type(add, C.items[0], 70); await sleep(400); await add.press('Enter'); await sleep(900);
await type(add, C.items[1], 50); await add.press('Enter'); await sleep(600);
for (const it of C.items.slice(2)){ await type(add, it, 40); await add.press('Enter'); await sleep(350); }
await frame().evaluate(() => document.activeElement && document.activeElement.blur());
await hold(said);

// 4 sections + tick
said = await step('due');
const row = name => app.locator('#main .item:not(.done)').filter({ hasText: name }).first();
await tap(row(C.due).locator('.body'), { wait: 700 });
await app.locator('#eRepeat').scrollIntoViewIfNeeded(); await sleep(300);
await app.locator('#eRepeat').selectOption('week'); await sleep(900);
await tap(app.locator('#eSave'), { wait: 1600 });
await hold(said);

said = await step('photo');
const eggsJpg = await makePhoto(browser, 'eggs');
await tap(row(C.photo).locator('.body'), { wait: 700 });
await app.locator('#ePhotoAdd').scrollIntoViewIfNeeded();
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap(app.locator('#ePhotoAdd'), { wait: 100 })]);
await chooser.setFiles(eggsJpg);
await app.locator('#ePhotoThumb img').waitFor({ timeout: 15000 }); await sleep(900);
await tap(app.locator('#eSave'), { wait: 1000 });
await tap(row(C.photo).locator('.item-photo'), { wait: 2200 });
await tap(app.locator('#photoClose'), { wait: 500 });
// a file on the whole list (v163): + Add beside Attachments
await scrollApp(0); await sleep(400);
await tap(app.locator('#fileAdd'), { wait: 700 });
const [docChooser] = await Promise.all([page.waitForEvent('filechooser'), tap(app.locator('#fileDoc'), { wait: 100 })]);
await docChooser.setFiles({ name: C.file, mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(240_000, 65)]) });
await app.locator('#files .at-tile[data-file]').first().waitFor({ timeout: 15000 }); await sleep(1800);
await hold(said);

said = await step('tick');
await scrollApp(250); await sleep(900); await scrollApp(0);
await tap(app.locator('#mTick'), { wait: 800 });
for (const name of C.tick) await tap(app.locator('#main .item:not(.done)').filter({ hasText: new RegExp(name, 'i') }).first().locator('.check'), { wait: 900 });
await hold(said);

// 5 history
said = await step('history');
await scrollApp(0); await sleep(500);   // the tabs are under the full title
await tap(app.locator('#mHist'), { wait: 1200 });
await hold(said);

// 6 the + New menu
said = await step('new');
await scrollApp(0); await sleep(500);
await tap(app.locator('#mPlan'), { wait: 600 });
await tap(app.locator('#newBtn'), { wait: 2400 });
await hold(said, -1200);

// 7 notebook + a note
said = await step('notebook');
await tap(app.locator('#newNotebookBtn'), { wait: 600 });
await type(app.locator('#lName'), C.notebook, 55);
await app.locator('#lDesc').fill(C.notebookDesc); await sleep(500);
await tap(app.locator('#lSave'), { wait: 900 });
await tap(app.locator('#newNoteBtn'), { wait: 500 });
await type(app.locator('#nTitle'), C.noteTitle, 55);
await app.locator('#nTitle').press('Enter');
// formatted (v119): a heading, a bold time, a red time and a checklist, using the bar under the note
await writeRichNote(app, page, C.rich, { click: l => tap(l, { wait: 250 }), delay: 45, rtl: lang === 'ar' });
await sleep(2400);
await tap(app.locator('#nBack'), { wait: 800 });
await hold(said);

// 8 a budget: + New > Budget with a limit, three amounts, the total and what's left
said = await step('budget');
await tap(app.locator('#newBtn'), { wait: 600 });
await tap(app.locator('#newBudgetBtn'), { wait: 500 });
await type(app.locator('#lName'), C.budget, 50);
await app.locator('#lLimit').fill(C.budgetLimit); await app.locator('#lCurrency').fill(C.budgetCurrency); await sleep(500);
await tap(app.locator('#lSave'), { wait: 800 });
await app.locator('#addAmount:not(.hidden)').waitFor();
for (const it of C.spend){ await type(add, it, 45); await add.press('Enter'); await sleep(700); }
await frame().evaluate(() => document.activeElement && document.activeElement.blur());
await sleep(800); await scrollApp(330); await sleep(1800);   // the % spent, the note and the days left
await frame().evaluate(() => { const c = document.querySelector('#budgetCats'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(1600);   // the pie chart by category
await tap(app.locator('#budgetCats .cl-row').first(), { wait: 900 });   // only that category's amounts (v112)
await frame().evaluate(() => { const c = document.querySelector('#catFilter'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); await sleep(1800);
await tap(app.locator('#catFilterClear'), { wait: 500 }); await scrollApp(0);
await hold(said, 600);

// 8b split costs: shared with Omar off to the side, then who paid what and who owes whom
said = await step('split');
await tap(app.locator('#newBtn'), { wait: 600 });
await tap(app.locator('#newSplitBtn'), { wait: 500 });
await type(app.locator('#lName'), C.split, 50);
await app.locator('#lCurrency').fill(C.budgetCurrency); await sleep(400);
await tap(app.locator('#lSave'), { wait: 800 });
await app.locator('#addExpenseBtn').waitFor();
await tap(app.locator('#shareBtn'), { wait: 500 }); await tap(app.locator('#shareNewBtn'), { wait: 400 });
await app.locator('#shareEmail').fill(who.otherEmail);
await tap(app.locator('#shareSheet .role-opt[data-role="edit"]'), { wait: 300 });
await tap(app.locator('#shareAddBtn'), { wait: 300 }); await app.locator('#shareSheet .share-alert').waitFor();
if (await app.locator('#shareSubBack').count()) await tap(app.locator('#shareSubBack'), { wait: 400 }); await tap(app.locator('#shareBack'), { wait: 500 });
// the app picks up the new person on its next start: open it again from My pocket
await frame().evaluate(() => location.reload());
await app.locator('body.home .home-row.k-split').first().waitFor({ timeout: 20000 }); await sleep(600);
await tap(app.locator('.home-row.k-split', { hasText: C.split }).first().locator('.home-open'), { wait: 900 });
await app.locator('#addExpenseBtn').waitFor();
// each expense through "+ Add expense": what for, how much, who paid
for (const [it, by] of C.splitRows){
  const m = /^(.*\S)\s+(\S+)$/.exec(it);
  await tap(app.locator('#addExpenseBtn'), { wait: 500 }); await app.locator('#expPaid .chip').nth(1).waitFor({ timeout: 15000 });
  await type(app.locator('#expName'), m[1], 45); await type(app.locator('#expAmount'), m[2], 60);
  if (by) await tap(app.locator('#expPaid .chip', { hasText: who.other }).first(), { wait: 300 });
  await tap(app.locator('#expSave'), { wait: 700 });
}
await sleep(600);
await frame().evaluate(() => { const c = document.querySelector('#splitWho'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(2200);
// Omar pays Sara back: Settle fills in who and how much, Save, and they're all square
await tap(app.locator('#splitWho .sw-settle').first(), { wait: 1600 });
await tap(app.locator('#paySave'), { wait: 600 });
await app.locator('#splitWho .sw-settle').waitFor({ state: 'detached', timeout: 15000 });
await frame().evaluate(() => { const c = document.querySelector('#splitHero'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(1800); await scrollApp(0);
await hold(said, 400);

// 8c a weight tracker: lose weight toward a goal; the weeks before are filled in, today's weight is typed
said = await step('weight');
await tap(app.locator('#newBtn'), { wait: 600 });
await tap(app.locator('#newWeightBtn'), { wait: 500 });
await tap(app.locator('.aim-pick .chip[data-aim="lose"]'), { wait: 300 });
await type(app.locator('#lName'), C.weight, 50);
await tap(app.locator('.unit-pick .chip[data-unit="kg"]'), { wait: 300 });
await app.locator('#lStart').fill(C.weightStart); await sleep(300); await app.locator('#lGoal').fill(C.weightGoal); await sleep(500);
await tap(app.locator('#lSave'), { wait: 600 });
await app.locator('#weightCard').waitFor();
await seedWeighIns(frame(), C.weighIns);
await app.locator('#main .weigh-in').nth(C.weighIns.length - 1).waitFor({ timeout: 15000 }); await sleep(600);
await tap(add, { wait: 200 });
await type(add, C.weighToday, 120); await sleep(300); await add.press('Enter'); await sleep(1200);
await frame().evaluate(() => document.activeElement && document.activeElement.blur());
await frame().evaluate(() => { const c = document.querySelector('#weightChart'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(2600); await scrollApp(0);
await hold(said, 400);

// 8c2 a money collection: the total and each person's amount, then people paying in cash or by bank, one still to pay
said = await step('collect');
await tap(app.locator('#newBtn'), { wait: 600 });
await tap(app.locator('#newCollectBtn'), { wait: 500 });
await type(app.locator('#lName'), C.collect, 50);
await app.locator('#lGoalAmt').fill(C.collectGoal); await sleep(300); await app.locator('#lEach').fill(C.collectEach); await sleep(300);
await app.locator('#lCurrency').fill(C.collectCurrency); await sleep(400);
await tap(app.locator('#lSave'), { wait: 600 });
await app.locator('#addPayerBtn').waitFor();
for (const [i, [name, amount, how, bank, toBank, paid]] of C.payers.entries()){
  await tap(app.locator('#addPayerBtn'), { wait: 400 });
  if (i === 0){ await type(app.locator('#colName'), name, 50); await tap(app.locator(`#colHow .chip[data-method="${how}"]`), { wait: 300 }); if (bank){ await app.locator('#colBankSel').selectOption({ label: bank }); await sleep(500); await app.locator('#colToBankSel').selectOption({ label: toBank }); await sleep(500); } }
  else { await app.locator('#colName').fill(name); await app.locator(`#colHow .chip[data-method="${how}"]`).click(); if (bank){ await app.locator('#colBankSel').selectOption({ label: bank }); await app.locator('#colToBankSel').selectOption({ label: toBank }); } await sleep(250); }
  await app.locator('#colAmount').fill(amount);
  if (!paid) await tap(app.locator('#colPaid .chip[data-paid="false"]'), { wait: 300 });
  await tap(app.locator('#colSave'), { wait: i === 0 ? 900 : 350 });
}
await frame().evaluate(() => { const c = document.querySelector('#collectCard'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); await sleep(2200);
await frame().evaluate(() => { const c = document.querySelector('#collectWaiting'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(1200);
await tap(app.locator('#collectWaiting .col-mark').first(), { wait: 1400 });
await scrollApp(0);
await hold(said, 400);

// 8c3 a savings circle: the amount, the people in turn, then the first round's payments and the pot handed over
said = await step('circle');
await tap(app.locator('#newBtn'), { wait: 600 });
await tap(app.locator('#newCircleBtn'), { wait: 500 });
await type(app.locator('#lName'), C.circle, 50);
await app.locator('#lEach').fill(C.circleEach); await sleep(300); await app.locator('#lCurrency').fill(C.collectCurrency); await sleep(500);
await tap(app.locator('#lSave'), { wait: 600 });
for (const [i, name] of C.circlePeople.entries()){
  await tap(app.locator('#addMemberBtn'), { wait: 350 });
  if (i === 0) await type(app.locator('#cirName'), name, 50); else await app.locator('#cirName').fill(name);
  await sleep(200); await tap(app.locator('#cirSave'), { wait: 350 });
}
await scrollApp(0); await sleep(900);
await tap(app.locator('#circleStart'), { wait: 1000 });
await frame().evaluate(() => { const c = document.querySelector('#circleCard'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); await sleep(900);
for (let i = 0; i < C.circlePeople.length; i++) await tap(app.locator('#circleWaiting .col-mark').first(), { wait: 450 });
await scrollApp(0); await sleep(700);
await tap(app.locator('#circleGive'), { wait: 1800 });
await hold(said, 400);

// 8c4 contacts: a person typed in with a photo of their business card, two more, a search, then the person's page
said = await step('contacts');
const cardJpg = await makePhoto(browser, 'card-' + lang);
await app.locator('#status.show').waitFor({ state: 'detached' });   // the round's message would cover the Contact row
await tap(app.locator('#newBtn'), { wait: 600 });
await app.locator('#newContactsBtn').scrollIntoViewIfNeeded(); await tap(app.locator('#newContactsBtn'), { wait: 600 });   // the form opens at once (v176)
for (const [i, c] of C.people.entries()){
  if (i > 0) await tap(app.locator('#homeKindAdd'), { wait: 400 });
  await app.locator('#conSheet:not(.hidden)').waitFor();
  if (i === 0){
    const [cardChooser] = await Promise.all([page.waitForEvent('filechooser'), tap(app.locator('#conGal'), { wait: 100 })]);
    await cardChooser.setFiles(cardJpg); await app.locator('.ct-picked[data-side="front"]').waitFor({ timeout: 15000 }); await sleep(900);
    await type(app.locator('#conName'), c.name, 50);
  } else await app.locator('#conName').fill(c.name);
  await app.locator('#conJob').fill(c.job); await app.locator('#conCompany').fill(c.company); await app.locator('#conPhone').fill(c.phone); if (c.email) await app.locator('#conEmail').fill(c.email);
  await sleep(i === 0 ? 700 : 200); await tap(app.locator('#conSave'), { wait: i === 0 ? 800 : 400 });
}
await app.locator('.ct-row').nth(C.people.length - 1).waitFor(); await scrollApp(0); await sleep(600);
await type(app.locator('#homeSearch'), C.contactSearch, 100); await sleep(1100);
await app.locator('#homeSearch').fill(''); await sleep(300);
await tap(app.locator('.ct-row', { hasText: C.people[0].name }).locator('.ct-open'), { wait: 600 });
await app.locator('.ct-pic img[src^="blob:"]').first().waitFor({ timeout: 15000 }); await sleep(2200);
await tap(app.locator('#contactBack'), { wait: 500 });
await hold(said, 400);

// 8d reminders: + New > Reminder, straight onto the one Reminders page; every 15 minutes from 7 pm until 8 pm
said = await step('reminders');
await tap(app.locator('#homeNewBtn'), { wait: 600 });
await tap(app.locator('#newReminderBtn'), { wait: 700 });
await app.locator('#main.reminders').waitFor();
await app.locator('#sheet:not(.hidden) #eName').waitFor(); await sleep(400);
await type(app.locator('#eName'), C.reminder, 60); await sleep(500);
{ const d = new Date(); d.setDate(d.getDate() + 1); const z = n => String(n).padStart(2, '0');
  await app.locator('#eDue').fill(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T19:00`); await sleep(700); }
await frame().evaluate(() => document.activeElement && document.activeElement.blur());
await app.locator('#eEveryBox').evaluate(e => e.scrollIntoView({ behavior: 'smooth', block: 'center' })); await sleep(700);
await app.locator('#eEvery').selectOption('15'); await sleep(900);
await app.locator('#eUntil').fill('20:00'); await sleep(900);
await tap(app.locator('#eSave'), { wait: 1600 });
await hold(said, 400);

// 9 My pocket: everything on one page, then a search that finds an item inside a list
said = await step('home');
await tap(app.locator('#pageBack'), { wait: 1400 });   // from the Reminders page, ‹ goes back to My pocket
await tap(app.locator('#homeSearch'), { wait: 200 });
await type(app.locator('#homeSearch'), C.homeSearch, 90); await sleep(1600);
await app.locator('#homeSearch').fill(''); await sleep(500);
await frame().evaluate(() => document.activeElement && document.activeElement.blur());
// the View menu: cards, then a grid, then back to the usual rows
await tap(app.locator('#homeViewBtn'), { wait: 700 });
await tap(app.locator('#viewSheet .vw-lay[data-layout="cards"]'), { wait: 900 });
await tap(app.locator('#viewDone'), { wait: 1600 });
await tap(app.locator('#homeViewBtn'), { wait: 600 });
await tap(app.locator('#viewSheet .vw-lay[data-layout="grid"]'), { wait: 900 });
await tap(app.locator('#viewDone'), { wait: 1600 });
await tap(app.locator('#homeViewBtn'), { wait: 500 });
await tap(app.locator('#viewReset'), { wait: 500 });
await tap(app.locator('#viewDone'), { wait: 600 });
await hold(said);

// 10 share the notebook with Omar
said = await step('archive');
await tap(app.locator('.home-row', { hasText: C.budget }).first().locator('.home-edit'), { wait: 800 });
await tap(app.locator('#lArchive'), { wait: 1400 });
await tap(app.locator('.home-filter .chip[data-filter="archived"]'), { wait: 1500 });
await tap(app.locator('.home-row.archived .home-restore').first(), { wait: 1400 });
await hold(said);

said = await step('share');
await tap(app.locator('.home-row', { hasText: C.notebook }).first().locator('.home-open'), { wait: 700 });
await tap(app.locator('#shareBtn'), { wait: 700 }); await tap(app.locator('#shareNewBtn'), { wait: 500 });
await type(app.locator('#shareEmail'), who.otherEmail, 40);
await sleep(600);
await tap(app.locator('#shareAddBtn'), { wait: 1300 });
if (!(await app.locator('#shareSheet .member.open').count())) await tap(app.locator('#shareSheet .member .top').first(), { wait: 400 });
await frame().evaluate(() => { const b = document.querySelector('#shareSheet .share-body'); if (b) b.scrollTo({ top: b.scrollHeight, behavior: 'smooth' }); });
await sleep(1600);
// back to the tabs: People, then My things (each list, notebook and budget with who can open it)
if (await app.locator('#shareSubBack').count()) await tap(app.locator('#shareSubBack'), { wait: 700 });
await tap(app.locator('#shareSheet .st-tab[data-tab="things"]'), { wait: 1600 });
await hold(said, -500);
await tap(app.locator('#shareBack'), { wait: 500 });

// 11 Omar adds to the note; it arrives live
said = await step('live');
await omar.reload(); await omar.locator('#main').waitFor(); await sleep(800);
await openShared(omar, who.me, C.notebook);
await omar.locator('.note-card').first().click();
await omar.locator('#nBody').click(); await omar.keyboard.press('Control+End');
await omar.keyboard.type(C.otherAdds, { delay: 30 });
await sleep(1600);
await omar.locator('#nBack').click();
await app.locator('.note-card', { hasText: C.otherAdds.trim().split('\n').pop() }).waitFor({ timeout: 15000 });
await hold(said, 600);

// 12 the bell: Omar also writes a new note; Sara opens the edited one from her notifications
said = await step('bell');
await omar.locator('#newNoteBtn').click(); await omar.locator('#nTitle').fill(C.otherNote); await omar.locator('#nBody').fill(C.otherNoteBody);
await sleep(2200); await omar.locator('#nBack').click();
await app.locator('#bellBtn .bell-n').filter({ hasText: '2' }).waitFor({ timeout: 15000 });
await sleep(4600); // the short message about the new note shows first, then fades
await tap(app.locator('#bellBtn'), { wait: 2200 });
await tap(app.locator('#inboxSheet .n-row[data-kind="noteEdited"]'), { wait: 1200 });
await hold(said, -600);

// 13 version history (the note is open from the bell)
said = await step('versions');
await tap(app.locator('#nHist'), { wait: 1100 });
await tap(app.locator('.ver-row').first(), { wait: 2200 });
await tap(app.locator('#nBack'), { wait: 600 });
await tap(app.locator('.ver-row').nth(1), { wait: 1800 });
await tap(app.locator('#nBack'), { wait: 400 });
await tap(app.locator('#nBack'), { wait: 400 });
await tap(app.locator('#nBack'), { wait: 600 });
await tap(app.locator('#mHist'), { wait: 1500 });
await hold(said);

// 14 the other language
said = await step('lang');
await tap(app.locator('#userBtn'), { wait: 600 });
await tap(app.locator('#uLang'), { wait: 300 });
await sleep(1500); await app.locator('body.home .home-row').first().waitFor({ timeout: 15000 }); await sleep(800);   // the app comes back in My pocket, in the other language
await scrollApp(300); await sleep(1200); await scrollApp(0);
await hold(said, 800);

// 15 the app colour: open the account menu and try a few colours, then back to the default
said = await step('theme');
await tap(app.locator('#userBtn'), { wait: 700 });
await tap(app.locator('#uColor'), { wait: 700 });
for (const n of ['lagoon', 'orchid', 'pumpkin', 'leaf', 'stone']) await tap(app.locator(`#userSheet .theme-swatch[data-theme="${n}"]`), { wait: 1100 });
await tap(app.locator('#userSheet .theme-swatch[data-theme="ocean"]'), { wait: 900 });
// light or dark: Dark for a moment, then back to Auto
await app.locator('#userSheet .mode-card[data-mode="dark"]').scrollIntoViewIfNeeded();
await tap(app.locator('#userSheet .mode-card[data-mode="dark"]'), { wait: 1500 });
await tap(app.locator('#userSheet .mode-card[data-mode="auto"]'), { wait: 900 });
await tap(app.locator('#userSheet .u-close'), { wait: 400 });
await hold(said, 600);

// 16 outro
said = await step('outro');
await hold(said, 1200);

const total = (Date.now() - startAt) / 1000;
const skip = (startAt - t0) / 1000;
await ctx.close(); // finishes the video
const webm = (await page.video().path());
await browser.close();

execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', skip.toFixed(2), '-i', webm, '-t', total.toFixed(2),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', '-an', outMp4]);
const posterAt = cues.find(c => c[1] === STEPS.find(s => s.id === 'versions')[lang][2])[0] + 4.5;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(posterAt), '-i', outMp4, '-frames:v', '1', '-q:v', '3', outPoster]);
fs.writeFileSync(path.join(here, `narration-times-${lang}.json`), JSON.stringify(cues, null, 1) + '\n');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${path.relative(root, outMp4)}: ${total.toFixed(1)} s, ${cues.length} cues -> tools/demo-video/narration-times-${lang}.json`);
