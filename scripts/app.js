// Tickwise app logic
// Accounts and lists live in Firebase's Firestore behind the app's own server (server/). Reading works through
// data-store.js; every change is a named server action (server/Actions/Actions.cs).
import { collection, doc, readDoc, readCollection, keptDoc, keptCollection, removeField, listen, act as serverAct, onPending, pushCall, sendNow } from "./data-store.js?v=187";
import { currentUser, onUserChanged, register, signIn, requestPasswordReset, changePassword, sendShareEmail, signOut } from "./account.js?v=187";
import { t, has, tBoth, tEach, lang, isAr, normDigits, dateLocale, itemsCount, itemsAdded, notesCount, entriesCount, expensesCount, peopleCount, contactsCount, daysLeftText, daysToEndText, everyText, unitLabel, setLang, applyStatic } from "./translations.js?v=187";
import { openHelp } from "./help-chat.js?v=187";
import { makeXlsx } from "./xlsx.js?v=187";
import { shrinkPhoto, pickPhoto, showPhoto, photoSrc, thumbSrc } from "./photos.js?v=187";
import { startAttachments, drawFiles, parseFiles } from "./attachments.js?v=187";
import { setBusyText, busyButton, busyLook, buttonWork } from "./loading-feedback.js?v=187";
import { startInbox, bellButton, ago, inboxOpen, closeInbox } from "./notifications.js?v=187";
import { richEditor, cleanHtml, htmlToText, noteHtml, getOffsets, setOffsets, HTML_MAX } from "./rich-text.js?v=187";
import { TYPES, CHECKLIST_TYPES, SHOP_SUG, SCALE, SCALE_SVG, iconText } from "./list-types.js?v=187";
// a list's icon: an emoji, or the drawn scale of a weight tracker
function listIcon(tag, cls, e){ const x=el(tag, cls); if (e===SCALE) x.innerHTML=SCALE_SVG; else x.textContent=e||''; return x; }
import { CATS, parseItemText, findOpenDuplicate, fmtQty, itemText, qtyStep, parseRecipe, spendByCat, entryCat, counted, splitBudget, isPayment, spending, BUDGET_COLORS, REPEATS, repeatDays, daysRepeat, okRepeat, nextRound, repeatDue, repeatWaiting, repeatIsDue, roundQty, QTY_MAX, UNIT_IDS, guessCat as guessCatFor, groupBySection, byName, sortLists, sortMyLists, sortTrips, mergeRecent, roleOn, roleCanEdit, sharesWithMe, isEmail, listBase, dayKey, normQ, matches, noteTitle, noteSnippet, sortNotes, noteMatches, sortVersions, lineDiff, nameKey, parseAmount, splitEntryText, budgetSummary, budgetLevel, budgetPeriod, newMonthChoices, budgetPace, sortEntries, fmtAmount, groupAmount, amountIn, parseWeight, splitWeighIn, weightSummary, weightGood, fmtWeight, sortWeighIns, weightJump, goalFits, collectSummary, collectBanks, sortCollect, collectMethod, collectPaid, CIRCLE_EVERY, CIRCLE_MIN, CIRCLE_MAX, circlePaid, circleSummary, circleDate, leavePlan, moveTurn, drawLots, sortCircle, SA_BANKS, findBank, bankName, EVERY_MIN, EVERY_MAX, EVERY_PRESETS, EVERY_UNITS, okEvery, nextRemind, everyParts, untilFrom, reminderGroups, reminderSummary, dayStart, addDays, weekStart, remindersOn, reminderDays, CONTACT_FIELDS, sortContacts, dialNumber, whatsappNumber, webLink, contactMatches, LABELS_MAX, cleanLabels, isPlainBook, labelsOf, allLabels, hasLabel, sameLabels, vCard } from "./list-logic.js?v=187";
applyStatic();
setBusyText(k => t({save:'busySave', load:'busyLoad', work:'busyWork', slow:'busySlow'}[k]));
// "Loading…" with a spinner, in place of a list, notebook or version history that hasn't arrived yet
function loadingBlock(msg){ const e=el('div','empty loading-state'); e.setAttribute('role','status'); const sp=el('span','spin'); sp.setAttribute('aria-hidden','true'); e.append(sp, el('div',null,msg)); return e; }
const CAT = Object.fromEntries(CATS.map(c=>[c.id,c]));
// ---- list types: each type has its own sections and suggestions ----
const tl = t;
// a word that depends on the type: summary_todo, tabTick_packing… falling back to the shopping wording
const tw = (key, vars) => { const ty=curType(); if (ty!=='shopping'){ const k=key+'_'+ty; if (has(k)) return t(k,vars); } return t(key,vars); };
const curType = () => { const l=allLists().find(x=>x.id===listId); return l && TYPES[l.type] ? l.type : 'shopping'; };
const curCats = () => curType()==='shopping' ? CATS : TYPES[curType()].cats;
const catOf = id => curCats().find(c=>c.id===id) || curCats().find(c=>c.id==='other');
// which words a kind of list uses (newBudgetTitle, archivedSplit, …) and whether it is a checklist
const kindK = ty => ty==='notes' ? 'Notebook' : ty==='budget' ? 'Budget' : ty==='split' ? 'Split' : ty==='weight' ? 'Weight' : ty==='collect' ? 'Collect' : ty==='circle' ? 'Circle' : ty==='contacts' ? 'Contacts' : ty==='reminders' ? 'Reminders' : 'List';
const isChecklist = l => l.type!=='notes' && l.type!=='budget' && l.type!=='split' && l.type!=='weight' && l.type!=='collect' && l.type!=='circle' && l.type!=='contacts' && l.type!=='reminders';
const catLabel = c => curType()==='shopping' ? t('cat_'+c.id) : (curType()==='general' ? tl('cat_general_other') : (c.id==='other' ? t('cat_other') : tl('cat_'+c.id)));
const typeSuggestions = () => { const ty=curType(); const src = ty==='shopping' ? SHOP_SUG : (TYPES[ty].sug||{}); return src[lang] || src.en || []; };
const guessCat = name => guessCatFor(name, curType());

// ---- state ----
let db=null, user=null, me=null, items=new Map(), recent=[], mode='plan', pickedCat=null, offline=false;
const names = {}; // id -> display name
let editing=null, editCat=null, editWho=null, trips=[], itemsSeen=false, tripsSeen=false;
const $ = id=>document.getElementById(id);

try{ mode = localStorage.getItem('listsMode')||'plan'; if (mode==='shop') mode='tick'; }catch(e){}

// ---- changes: every change is a server action ----
// args say what the person did; ops say how the records look here until the server confirms (see data-store.js)
const here = () => ({owner, list:listId});
const P = path => curBase+path;   // full record path inside the open list
function change(name, args, ops){ return serverAct(name, args, ops||[]).catch(err=>{ handleWriteError(err); }); }
function handleWriteError(err){
  const code = err && err.code;
  if (code==='permission-denied') setStatus(t('errPerm'), true);
  else if (code==='duplicate-name') setStatus(t('dupNameSaved'), true);
  else if (code==='circle-started') setStatus(t('ciFixed'), true);
  else if (code==='circle-paid-ahead') setStatus(t('ciAheadErr'), true);
  else if (code==='circle-someone-left') setStatus(t('ciLeftErr'), true);
  else if (code==='circle-not-all-paid') setStatus(t('ciGiveErr'), true);
  else if (code==='archived') setStatus(t('archivedMsg'), true);
  else setStatus(t('errSave'), true);
}
// Status messages show as a small toast near the bottom and go away on their own: confirmations after
// 4 seconds, warnings after 7. Tapping the toast closes it. Only ongoing states (offline, live updates
// stopped) pass keep=true and stay until the code clears them.
let statusTimer=null;
function setStatus(msg, warn, keep){
  const s=$('status'); clearTimeout(statusTimer); statusTimer=null;
  if (!s.onclick) s.onclick=hideStatus;
  s.textContent=msg||''; s.className='status'+(warn?' warn':'')+(msg?' show':'');
  if (msg && !keep) statusTimer=setTimeout(hideStatus, warn ? 7000 : 4000);
}
function hideStatus(){
  const s=$('status'); clearTimeout(statusTimer); statusTimer=null; readyHint=false;
  s.classList.remove('show');
  // let it fade out, then empty it (unless a new message arrived meanwhile)
  statusTimer=setTimeout(()=>{ statusTimer=null; if (!s.classList.contains('show')){ s.textContent=''; s.className='status'; } }, 250);
}

// local fallback (no sync) so the page still works
function localOnly(){ return !db; }

// ---- permissions: can this person change the list they're looking at? ----
// access is per list: the owner decides, list by list, who can view or edit it
function myRoleOn(o, lid){ return roleOn(sharedWithMe, uid, o, lid===undefined?listId:lid); }
// v94: an archived list, notebook or budget is kept as it was: nobody changes it until its owner restores it
const curArchived = () => { const l=allLists().find(x=>x.id===listId); return !!(l && l.archived); };
function canEdit(){ return roleCanEdit(myRoleOn(owner)) && !curArchived(); }
function viewOnly(){ setStatus(t(curArchived() ? 'archivedMsg' : 'viewOnlyMsg'), true); }
// the note at the top of a list someone can't change: archived (owner gets a Restore button) or shared view-only
function roNote(box){
  const v=el('div','viewonly');
  if (curArchived()){
    const l=allLists().find(x=>x.id===listId), K=kindK(l.type);
    v.classList.add('archived-note'); v.id='archivedNote';
    v.appendChild(el('b',null,t('archivedTitle')));
    v.appendChild(document.createTextNode(' '+t(owner===uid ? 'archivedText'+K : 'archivedTextShared'+K, {date:l.archivedAt?fmtShortDate(l.archivedAt):''})));
    if (owner===uid){ const r=el('button','btn archive-restore',t('restore')); r.type='button'; r.id='archivedRestore'; r.onclick=()=>archiveList(l, false); v.appendChild(r); }
  } else { v.appendChild(el('b',null,t('viewOnlyTitle'))); v.appendChild(document.createTextNode(t('viewOnlyText',{list:ownerName(owner)}))); }
  box.appendChild(v);
}

async function addItem(raw){
  if (!hasList()) return;
  if(!canEdit()) return viewOnly();
  const parsed = parseItemText(raw); if(!parsed) return;
  addParsed(parsed);
}
// parsed: {name, qty, unit, note} (from parseItemText, or an item from History)
function addParsed(parsed){
  const text = parsed.name, qty = parsed.qty, unit = parsed.unit||'', desc = parsed.note||'';
  const existing = findOpenDuplicate(items.values(), text, unit);
  if (existing){
    if (desc && !existing.note){ items.set(existing.id,{...existing,note:desc}); if(!localOnly()) change('item.update', {...here(), id:existing.id, note:desc}, [{path:P('items/'+existing.id), op:'update', data:{note:desc}}]); }
    return changeQty(existing.id, roundQty(existing.qty+qty));
  }
  const cat = pickedCat || guessCat(text);
  const data = {name:text, qty, unit, cat, note:desc, done:false, addedBy:me||null, doneBy:null, createdAt:Date.now()};
  if (localOnly()){ const id='l'+Date.now(); items.set(id,{id,...data}); render(); return; }
  const ref = db.collection('items').doc();
  items.set(ref.id,{id:ref.id,...data}); render();
  const args = {...here(), id:ref.id, name:text, qty, cat, note:desc}; if (unit) args.unit = unit;
  change('item.add', args, [{path:P('items/'+ref.id), op:'set', data}]);
}
// Repeat > On chosen days: a chip per day of the week, in the order the week starts
const dayName = (d, style='short') => new Date(2026, 0, 4+d).toLocaleDateString(dateLocale, {weekday:style});   // 4 Jan 2026 was a Sunday
function setRepeatDays(days){
  const box=$('eRepeatDays'); box.innerHTML='';
  for (let i=0;i<7;i++){
    const d=(WEEK_FIRST+i)%7, b=el('button','chip'+(days.includes(d)?' on':''), dayName(d));
    b.type='button'; b.dataset.day=d; b.title=dayName(d,'long'); b.setAttribute('aria-pressed', String(days.includes(d)));
    b.onclick=()=>{ b.classList.toggle('on'); b.setAttribute('aria-pressed', String(b.classList.contains('on'))); };
    box.appendChild(b);
  }
  showRepeatDays();
}
const showRepeatDays = () => $('eRepeatDays').classList.toggle('hidden', $('eRepeat').value!=='days');
// what the Repeat box says: "" (never), day … month, or "days:1,4" (no day picked = never)
function readRepeat(){
  const v=$('eRepeat').value; if (v!=='days') return v;
  const d=[...$('eRepeatDays').querySelectorAll('.chip.on')].map(b=>+b.dataset.day);
  return d.length===7 ? 'day' : daysRepeat(d);
}
// "Every day", "Every week", or "Every Sun, Wed"
function repeatText(r){
  const days=repeatDays(r);
  if (!days) return t('repeat_'+r);
  const order=d=>(d-WEEK_FIRST+7)%7;
  return t('repeatOn', {days:[...days].sort((a,b)=>order(a)-order(b)).map(d=>dayName(d)).join(isAr?' و':', ')});
}
function toggle(id){
  if(!canEdit()) return viewOnly();
  const it = items.get(id); if(!it) return;
  if (it.done && it.repeat && it.doneAt && dayKey(it.doneAt)!==dayKey(Date.now())){
    items.set(id,{...it, done:false, doneBy:null, doneAt:null}); render();
    if (!localOnly()) change('item.renew', {...here(), id, doneAt:it.doneAt}, [{path:P('items/'+id), op:'update', data:{done:false, doneBy:null, doneAt:null}}]);
    return;
  }
  const done = !it.done;
  if (navigator.vibrate) try{navigator.vibrate(12)}catch(e){}
  // v132: a reminder that comes back is done for this round only: it moves on to its next start
  const nr = done && isReminders() ? nextRound(it, Date.now()) : null;
  if (nr){
    items.set(id,{...it, ...nr, done:false, doneBy:null, doneAt:null}); render();
    setStatus(t('rRoundDone',{when:fmtDue(nr.due)}));
    if (localOnly()) return;
    const now=Date.now();
    change('item.tick', {...here(), id, done:true, day:dayKey(now)},
      [{path:P('items/'+id), op:'update', data:{...nr, done:false, doneBy:null, doneAt:null}}, logHistory(it, true, now)]);
    return;
  }
  const doneAt = done ? Date.now() : null;
  items.set(id,{...it,done,doneBy:done?me:null,doneAt}); render();
  if (localOnly()) return;
  const t0 = doneAt || it.doneAt || Date.now();
  change('item.tick', {...here(), id, done, day:dayKey(t0)},
    [{path:P('items/'+id), op:'update', data:{done, doneBy:done?(me||null):null, doneAt}}, logHistory(it, done, t0)]);
}
// ---- automatic trips: every ticked item goes into that day's trip (the server files it; this updates the screen) ----
function logHistory(it, done, t){
  const key = 'd-'+dayKey(t||Date.now());
  const entry = done ? {name:it.name, qty:it.qty, unit:it.unit||'', cat:it.cat, note:it.note||'', by:me||null, at:t} : removeField();
  // update local copy right away
  let trip = trips.find(h=>h.id===key);
  if (done){
    if (!trip){ trip={id:key, at:t, items:[]}; trips=[trip, ...trips]; }
    trip.items = trip.items.filter(x=>x.key!==it.id).concat([{key:it.id, name:it.name, qty:it.qty, unit:it.unit||'', cat:it.cat, note:it.note||'', by:me, at:t}]);
    trip.at = Math.max(trip.at, t);
  } else if (trip){ trip.items = trip.items.filter(x=>x.key!==it.id); }
  return {path:P('trips/'+key), op:'merge', data:{day:dayKey(t||Date.now()), at:Date.now(), items:{[it.id]:entry}}};
}
// ticked items from an earlier day are already in History: tidy them off the list
function autoClearOld(){
  if(!canEdit()) return;
  const today = dayKey(Date.now());
  const old = [...items.values()].filter(i=>i.done && !i.repeat && i.doneAt && dayKey(i.doneAt)!==today);
  renewDue();
  if (!old.length) return;
  removeItems(old);
}
function changeQty(id, q){
  if(!canEdit()) return viewOnly();
  const it = items.get(id); if(!it) return;
  q = Math.min(roundQty(q), QTY_MAX);
  if (q<=0) return removeItem(id);
  items.set(id,{...it,qty:q}); render();
  if (!localOnly()) change('item.update', {...here(), id, qty:q}, [{path:P('items/'+id), op:'update', data:{qty:q}}]);
}
function removeItem(id){
  if(!canEdit()) return viewOnly();
  const it = items.get(id); if(!it) return;
  removeItems([it]);
  render();
}
// repeating items whose day has come go back on the list, unticked
function renewDue(){
  const now=Date.now();
  for (const it of [...items.values()].filter(i=>repeatIsDue(i, now))){
    items.set(it.id, {...it, done:false, doneBy:null, doneAt:null});
    if (!localOnly()) change('item.renew', {...here(), id:it.id, doneAt:it.doneAt}, [{path:P('items/'+it.id), op:'update', data:{done:false, doneBy:null, doneAt:null}}]);
  }
  render();
}
// items leave the list; their names are kept as suggestions (the server does both)
function removeItems(list){
  if(!list.length) return;
  for (const it of list) items.delete(it.id);
  recent = mergeRecent(recent, list);
  if (localOnly()) return;
  change('items.remove', {...here(), ids:list.map(i=>i.id)},
    [...list.map(i=>({path:P('items/'+i.id), op:'delete'})), {path:P('meta/recent'), op:'set', data:{items:recent.slice()}}]);
}
function clearDone(){
  if(!canEdit()) return viewOnly();
  const done = [...items.values()].filter(i=>i.done && !i.repeat);
  if(!done.length) return;
  removeItems(done);
  render();
}

// ---- edit sheet ----
// "1,5" / "١٫٥" → "1.5"
const normQty = v => String(v||'').replace(/[٠-٩]/g, d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,٫]/,'.').trim();
// draft: a reminder not saved yet (openNewReminder); it is added when the sheet is saved
let editDraft=null;
function openEdit(id, draft){
  if(!canEdit()) return;
  const it = draft || items.get(id); if(!it) return;
  editDraft = draft || null;
  if (isWeight()) return openWeighInEdit(it);
  if (isCollect()) return openCollect(it);
  if (isCircle()) return openCircle(it);
  if (isContacts()) return openContactForm(it);
  if (isPayment(it)) return openPay({edit:it});
  if (isSplit()) return openExpense(it);
  for (const x of ['eName','eNameLabel']) $(x).classList.remove('hidden');
  $('eDayBox').classList.add('hidden'); $('eNoteLabel').textContent=t('note'); $('eNote').placeholder=t('descPh');
  $('eAmountBox').querySelector('label').textContent=t('amount');
  editing=id; editCat=isBudget() ? ecat(it) : it.cat; editWho=it.assignee||null;
  $('eName').value=it.name; $('eNote').value=it.note||'';
  if (isReminders()){ $('eNoteLabel').textContent=t('rNoteLabel'); $('eNote').placeholder=t('rNotePh'); }
  // a budget entry has an amount instead of a section
  const bl=isBudget();
  const rl=isReminders();   // a reminder: what, when and how often; no sections, amounts or photos
  $('eTitle').textContent=t(bl?'editEntryTitle':rl?'rEditTitle':'editTitle');
  $('eAmountBox').classList.toggle('hidden', !bl); $('eCatsBox').classList.toggle('hidden', rl);
  $('eCatsBox').querySelector('label').textContent = t(bl?'bCategory':'section');
  $('eAmount').value = bl ? amountIn(it.amount) : '';
  // budgets and split costs: whether this amount counts in the totals
  $('eCountBox').classList.toggle('hidden', !bl); $('eCount').checked = !it.excluded;
  // quantity and unit (lists that count things)
  const hq = !bl && TYPES[curType()].qty;
  $('eQtyBox').classList.toggle('hidden', !hq);
  if (hq){
    $('eQty').value = String(it.qty);
    const sel=$('eUnit'); sel.innerHTML='';
    for (const u of ['', ...UNIT_IDS]){ const o=document.createElement('option'); o.value=u; o.textContent=u?unitLabel(u,2):t('unitNone'); sel.appendChild(o); }
    sel.value = it.unit||'';
  }
  // v132: on the Reminders page Repeat brings the whole reminder back (every week, on chosen days…); shown once it has a time
  $('eRepeatBox').classList.toggle('hidden', bl || (rl && !it.due));
  $('eRepeatBox').querySelector('label').textContent = t(rl ? 'rRepeatLabel' : 'repeatLabel');
  if (!bl){
    const rs=$('eRepeat'); rs.innerHTML='';
    for (const r of ['', ...REPEATS, 'days']){ const o=document.createElement('option'); o.value=r; o.textContent=t(r?'repeat_'+r:'repeatNever'); rs.appendChild(o); }
    const days = repeatDays(it.repeat);
    rs.value = days ? 'days' : (it.repeat||'');
    setRepeatDays(days || [new Date().getDay()]);
  }
  // v129: a time and its reminder are for the Reminders page only, not list items
  $('eDueBox').classList.toggle('hidden', !rl);
  $('eDueBox').querySelector('label').textContent = t(rl ? 'rWhen' : 'dueLabel'); $('eDueClear').textContent = t(rl ? 'rNoTimeBtn' : 'dueClear');
  // remind again every…: reminder lists (and an item of another list that already repeats, so it can be stopped)
  everyOn = rl;
  $('eDue').value = rl && it.due ? toLocalInput(it.due) : '';
  if (rl){ $('eUntil').value = it.until ? toLocalInput(it.until).slice(11) : ''; setEvery(it.every||0); }
  $('eCreated').textContent = it.createdAt ? '📅 '+fmtCreated(it.createdAt,'createdAt') : ''; $('eCreated').classList.toggle('hidden', !it.createdAt);
  $('ePhotoBox').classList.toggle('hidden', bl || rl);
  // a reminder someone shared with me: I can see it, tick it or take it off my page; only they change it
  const copy = rl && !!it.from;
  for (const x of ['eName','eNote','eDue','eDueClear','eEvery','eEveryN','eEveryUnit','eUntil','eUntilClear','eRepeat']) $(x).disabled = copy;
  $('eRepeatDays').querySelectorAll('.chip').forEach(b=>{ b.disabled = copy; });
  $('eSave').classList.toggle('hidden', copy);
  // v136: a tidy reminder sheet: one card for when and how often; a shared copy is shown as plain text, not greyed-out boxes
  const sbox=$('sheet').querySelector('.box'); sbox.classList.toggle('rem', rl); sbox.classList.toggle('copy', copy);
  $('eDueBox').querySelector('label').textContent = t(rl ? 'rWhen' : 'dueLabel');
  $('eUntilBox').querySelector('label').textContent = t(rl ? 'rUntilLabel' : 'everyUntil');
  $('eEveryBox').querySelector('.every-hint').textContent = t(rl ? 'rEveryHint' : 'everyHint');
  for (const b of ['eDueClear','eUntilClear']){ $(b).title=$(b).textContent; $(b).setAttribute('aria-label', $(b).textContent); }
  $('eCancel').textContent = t(copy ? 'close' : 'cancel');
  renderEditFrom(copy ? it : null); $('eView').classList.toggle('hidden', !copy); if (copy) renderEditView(it);
  $('eDel').classList.toggle('hidden', !!draft); $('eDel').textContent = t(copy ? 'rRemoveMine' : 'delete');
  if (draft) $('eTitle').textContent=t('rNewTitle');
  // one of my reminders can be shared with chosen people
  editShare = rl && !copy && owner===uid ? new Set(Object.keys(it.with||{})) : null;
  $('eShareBox').classList.toggle('hidden', !editShare); if (editShare) renderEditShare();
  renderEditCats(); renderEditWho(); renderEditPhoto(); $('sheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (editing===id) renderEditWho(); });
}
// ---- who gets an item: the owner and the people who may edit this list ----
const peopleCache=new Map();   // owner/list -> {at, people:[{uid,name}]}
function loadPeople(){
  const k=owner+'/'+listId, c=peopleCache.get(k);
  if (c && Date.now()-c.at<60e3) return Promise.resolve(c.people);
  if (navigator.onLine===false) return Promise.resolve(c ? c.people : []);
  return serverAct('list.people', here(), []).then(r=>{ const people=(r&&r.people)||[]; peopleCache.set(k,{at:Date.now(), people}); return people; }).catch(()=>[]);
}
function renderEditWho(){
  const c=peopleCache.get(owner+'/'+listId), people=(c&&c.people)||[], box=$('eWho');
  // only lists that someone else can edit too
  $('eWhoBox').classList.toggle('hidden', isBudget() || people.length<2);
  box.innerHTML='';
  const chip=(uid, label)=>{ const b=el('button','chip'+((editWho||null)===uid?' on':''), label); b.type='button'; b.dataset.uid=uid||''; b.onclick=()=>{ editWho=uid; renderEditWho(); }; box.appendChild(b); };
  chip(null, t('whoNobody'));
  for (const x of people) chip(x.uid, x.uid===uid ? t('me') : x.name || '•');
}
function whoLabel(it){ return it.assignee===uid ? t('me') : String(it.assigneeName||'').split(' ')[0]; }
function renderEditCats(){
  const box=$('eCats'); box.innerHTML='';
  if (isBudget()){
    const c=catOf(editCat), b=el('button','cat-btn on'); b.type='button'; b.id='eCatBtn'; b.style.setProperty('--c', catColor_(c.id));
    b.setAttribute('aria-haspopup','dialog'); b.append(el('span','cb-em',c.e), el('span','cb-l',catLabel(c)), el('span','cb-chev','▾'));
    b.onclick=()=>openCatSheet({ current:editCat, onPick:id=>{ editCat=id; renderEditCats(); } });
    box.appendChild(b); return;
  }
  for (const c of curCats()){
    const b=document.createElement('button'); b.type='button';
    b.className='chip'+(c.id===editCat?' on':''); b.textContent=c.e+' '+catLabel(c);
    b.onclick=()=>{editCat=c.id; renderEditCats();};
    box.appendChild(b);
  }
}
// ms <-> the value of <input type="datetime-local"> (local time, "2026-12-08T18:00")
function toLocalInput(ms){ const d=new Date(+ms), z=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; }
function fromLocalInput(v){ if (!v) return null; const ms=new Date(v).getTime(); return isFinite(ms) ? ms : null; }
$('eDueClear').onclick=()=>{ $('eDue').value=''; showEvery(); };
// ---- remind me again every…: a preset, or Other… with a number and a unit ----
let everyOn = false;
function showEvery(){
  const on = everyOn && !!$('eDue').value;
  if (everyOn) $('eRepeatBox').classList.toggle('hidden', !on);
  $('eEveryBox').classList.toggle('hidden', !on);
  $('eEveryCustom').classList.toggle('hidden', !on || $('eEvery').value!=='custom');
  $('eUntilBox').classList.toggle('hidden', !on || $('eEvery').value==='0');
}
$('eUntilClear').onclick=()=>{ $('eUntil').value=''; };
function setEvery(min){
  const sel=$('eEvery'); sel.innerHTML='';
  const opt=(v,txt)=>{ const o=document.createElement('option'); o.value=String(v); o.textContent=txt; sel.appendChild(o); };
  opt(0, t('everyOnce')); for (const m of EVERY_PRESETS) opt(m, everyText(m)); opt('custom', t('everyCustom'));
  const us=$('eEveryUnit'); us.innerHTML='';
  for (const u of Object.keys(EVERY_UNITS).reverse()){ const o=document.createElement('option'); o.value=u; o.textContent=t('everyUnit_'+u); us.appendChild(o); }
  const custom = min && !EVERY_PRESETS.includes(min);
  sel.value = custom ? 'custom' : String(min||0);
  const parts = everyParts(custom ? min : 1440);
  $('eEveryN').value = String(parts.n); us.value = parts.unit;
  showEvery();
}
// minutes between reminders, 0 for only once
function readEvery(){
  if (!everyOn || !$('eDue').value) return 0;
  const v=$('eEvery').value;
  if (v!=='custom') return +v||0;
  const n=Math.round(+normQty($('eEveryN').value)||0), m=n*(EVERY_UNITS[$('eEveryUnit').value]||60);
  return n>0 ? Math.min(Math.max(m, EVERY_MIN), EVERY_MAX) : 0;
}
$('eEvery').onchange=()=>{ showEvery(); if ($('eEvery').value==='custom') $('eEveryN').focus(); };
$('eDue').addEventListener('input', showEvery); $('eDue').addEventListener('change', showEvery);
// "Today 18:00", "Tomorrow 09:30", "Tue 9 Dec, 18:00"
function fmtDue(ms){
  const d=new Date(+ms), now=new Date(), time=d.toLocaleTimeString(dateLocale,{hour:'2-digit', minute:'2-digit'});
  const day=x=>new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff=Math.round((day(d)-day(now))/864e5);
  if (diff===0) return t('dueToday',{time});
  if (diff===1) return t('dueTomorrow',{time});
  return d.toLocaleDateString(dateLocale,{weekday:'short', day:'numeric', month:'short', ...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})})+', '+time;
}
// ---- photos (scripts/photos.js): one on an item, up to six on a note ----
const NOTE_PHOTOS_MAX = 6;
let photoBusy = false;
const photoPath = id => P('photos/'+id);
function openItemPhoto(it){
  if (!it.photo) return;
  showPhoto({ path: photoPath(it.photo.id), thumb: it.photo.thumb, alt: t('photoOf',{name:it.name}), closeLabel: t('close'), removeLabel: t('photoRemove'),
    onRemove: canEdit() ? ()=>removePhoto({item:it.id}, it.photo.id) : null });
}
function renderEditPhoto(){
  const box=$('ePhoto'), it=items.get(editing); box.innerHTML=''; if (!it) return;
  if (it.photo){
    const b=el('button','photo-thumb'); b.type='button'; b.id='ePhotoThumb'; b.setAttribute('aria-label', t('photoOf',{name:it.name}));
    const im=document.createElement('img'); im.src=thumbSrc(it.photo.thumb); im.alt=''; b.appendChild(im); b.onclick=()=>openItemPhoto(it);
    box.appendChild(b);
  }
  const add=el('button','photo-add', photoBusy ? t('photoAdding') : (it.photo ? '📷 '+t('photoChange') : '📷 '+t('photoAdd'))); add.type='button'; add.id='ePhotoAdd';
  add.disabled=photoBusy; add.onclick=()=>addPhoto({item:it.id});
  box.appendChild(add);
  if (it.photo){ const rm=el('button','photo-rm', t('photoRemove')); rm.type='button'; rm.id='ePhotoRm'; rm.onclick=()=>removePhoto({item:it.id}, it.photo.id); box.appendChild(rm); }
}
// pick, shrink and send; the photo isn't kept in the offline outbox (too big), so this needs a connection
async function addPhoto(target, file){
  if (photoBusy || !canEdit()) return;
  if (navigator.onLine===false) return setStatus(t('photoOffline'), true);
  if (target.note){ const n=notes.get(target.note); if (!n) return setStatus(t('photoNoteFirst'), true); if (n.photos.length>=NOTE_PHOTOS_MAX) return setStatus(t('photosMax',{n:NOTE_PHOTOS_MAX}), true); }
  file = file || await pickPhoto(); if (!file) return;
  photoBusy=true; refreshPhotoUi();
  try{
    let shot;
    try{ shot=await shrinkPhoto(file); }catch(e){ setStatus(t('photoNotPicture'), true); return; }
    const id=doc(collection(curBase+'photos')).id, info={id, thumb:shot.thumb, by:me, at:Date.now()};
    await sendNow('photo.add', {...here(), id, ...target, data:shot.data, thumb:shot.thumb});
    // show it now; the fresh copy from the server follows
    if (target.item){ const it=items.get(target.item); if (it){ items.set(it.id,{...it, photo:info}); render(); } }
    else { const n=notes.get(target.note); if (n){ notes.set(n.id,{...n, photos:[...n.photos, info]}); } }
  }catch(e){ setStatus(t(e && e.code==='resource-exhausted' ? 'photosMax' : 'photoFailed',{n:NOTE_PHOTOS_MAX}), true); }
  finally{ photoBusy=false; refreshPhotoUi(); }
}
async function removePhoto(target, id){
  if (!canEdit()) return;
  if (target.item){ const it=items.get(target.item); if (it){ items.set(it.id,{...it, photo:null}); render(); } }
  else { const n=notes.get(target.note); if (n) notes.set(n.id,{...n, photos:n.photos.filter(p=>p.id!==id)}); }
  refreshPhotoUi();
  try{ await sendNow('photo.remove', {...here(), id, ...target}); setStatus(t('photoRemoved')); }
  catch(e){ setStatus(t('photoFailed'), true); }
}
// ---- attachments on the whole list (v163, attachments.js) ----
let files=null;   // null until the open list's files are known
startAttachments({ path:P, target:here, canEdit, setStatus, date:fmtShortDate, newId:()=>doc(collection(curBase+'files')).id, redraw:renderFiles,
  added:f=>{ if (files && !files.some(x=>x.id===f.id)) files=[...files, {...f, by:me}]; },
  remove:async (f, target)=>{
    const base=curBase, before=files; files=files.filter(x=>x.id!==f.id); renderFiles();
    try{ await sendNow('file.remove', {...target, id:f.id}); setStatus(t('fileDeleted')); }
    catch(e){ if (curBase===base){ files=before; renderFiles(); } if (e && (e.code==='permission-denied' || e.code==='archived')) handleWriteError(e); else setStatus(t('fileDeleteFailed'), true); }
  } });
function renderFiles(){
  const l=hasList() && allLists().find(x=>x.id===listId);
  drawFiles($('files'), files, !!l && isChecklist(l) && mode!=='trips' && !itemQuery && !document.body.classList.contains('home'));
}
function refreshPhotoUi(){ if (editing) renderEditPhoto(); if (noteEd) renderNotePhotos(); }
function closeEdit(){ editing=null; editDraft=null; editShare=null; $('sheet').classList.add('hidden'); $('sheet').querySelector('.box').classList.remove('rem','copy'); for (const x of ['eFrom','eView','eShareBox']) $(x).classList.add('hidden'); }
// who shared this reminder with me, at the top of its sheet
function renderEditFrom(it){
  const f=$('eFrom'); f.innerHTML=''; f.classList.toggle('hidden', !it); if (!it) return;
  const name=it.from.name||t('someone'), txt=el('div','rf-txt');
  txt.append(el('b',null,t('rFromHead',{name})), el('small',null,t('rFromSub',{name})));
  f.append(el('span','rf-av',(String(name).trim()[0]||'•').toUpperCase()), txt);
}
// a shared reminder, read only: what it is, when, and how often
function renderEditView(it){
  const v=$('eView'); v.innerHTML='';
  v.appendChild(el('div','rv-name',it.name));
  if (it.note) v.appendChild(el('div','rv-note',it.note));
  const rows=el('div','rv-rows'), hm=ms=>new Date(+ms).toLocaleTimeString(dateLocale,{hour:'2-digit', minute:'2-digit'});
  const row=(ic,label,val)=>{ const r=el('div','rv-row'); const ico=el('span','rv-ic',ic); ico.setAttribute('aria-hidden','true'); r.append(ico, el('span','rv-l',label), el('span','rv-v',val)); rows.appendChild(r); };
  row('⏰', t('rWhen'), it.due ? fmtDue(it.due) : t('rNoTimeBtn'));
  if (it.due && it.every) row('🔁', t('remindAgain'), everyText(it.every)+(it.until ? ' '+t('everyUntilShort',{time:hm(it.until)}) : ''));
  if (it.due && okRepeat(it.repeat)) row('📅', t('rRepeatsLabel'), repeatText(it.repeat));
  v.appendChild(rows);
}
$('eCancel').onclick=closeEdit;
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && listSheet) closeListSheet(); });
$('sheet').onclick=e=>{ if(e.target.id==='sheet') closeEdit(); };
$('eDel').onclick=()=>{ const id=editing; closeEdit(); removeItem(id); };
$('eRepeat').onchange=showRepeatDays;
$('eSave').onclick=()=>{
  if (isWeight()) return saveWeighInEdit();
  if (isBudget()) return saveEntryEdit();
  // a new reminder is made now, with the words typed; when, how often and who it's shared with follow below
  if (editDraft){
    const nm=$('eName').value.trim().slice(0,120); if (!nm){ $('eName').focus(); return; }
    editing=addReminderItem(nm, $('eNote').value.trim()); editDraft=null;
  }
  const id=editing, it=items.get(id), share=editShare; closeEdit(); if(!it) return;
  if (share){ const now=[...share].sort(); if (now.join(',')!==Object.keys(it.with||{}).sort().join(',')) shareReminder(id, now); }
  const name=$('eName').value.trim()||it.name, note=$('eNote').value.trim();
  const hq = !$('eQtyBox').classList.contains('hidden');
  const q0 = +normQty($('eQty').value), qty = hq && q0>0 ? Math.min(roundQty(q0), QTY_MAX) : it.qty, unit = hq ? $('eUnit').value : (it.unit||'');
  const timed = isReminders();   // v129: only reminders have a time
  let due = timed ? fromLocalInput($('eDue').value) : (it.due||null); const dueChanged = (due||null)!==(it.due||null);
  const every = timed ? readEvery() : (it.every||0), everyChanged = every!==(it.every||0);
  // repeats can stop at a time: that time on the due day (or the next day, for 23:00 to 01:00)
  const until = !timed ? (it.until||null) : every ? untilFrom(due, $('eUntil').value) : null, untilChanged = (until||null)!==(it.until||null);
  if (name===it.name && note===(it.note||'') && editCat===it.cat && qty===it.qty && unit===(it.unit||'') && (editWho||null)===(it.assignee||null) && (timed && !due ? '' : readRepeat())===(it.repeat||'') && !dueChanged && !everyChanged && !untilChanged) return;
  // a time already past that reminds again shows its next time (the server moves it the same way)
  const nx = due && every && !it.done && due<=Date.now() ? nextRemind(due, every, Date.now()) : null;
  const shown = nx && !(until && nx>until) ? nx : due;
  const rep = timed && !due ? '' : readRepeat();
  items.set(id,{...it,name,note,cat:editCat,qty,unit,repeat:rep,due:shown,every:every||undefined,until:until||undefined, ...(timed && rep && (dueChanged || rep!==(it.repeat||'')) ? {roundAt:due} : {})}); render();
  const args = {...here(), id, name, note, cat:editCat}, data = {name,note,cat:editCat};
  if (qty!==it.qty){ args.qty=qty; data.qty=qty; }
  if (unit!==(it.unit||'')){ args.unit=unit; data.unit=unit; }
  const repeat=rep;
  if (repeat!==(it.repeat||'')){ args.repeat=repeat; data.repeat=repeat; }
  // a reminder that comes back follows the person's own calendar (days of the week, months)
  if (timed && repeat){ args.tz=-new Date().getTimezoneOffset(); data.tz=args.tz; if (due && (dueChanged || repeat!==(it.repeat||''))) data.roundAt=due; }
  if (dueChanged){ args.due=due; data.due=due===null ? removeField() : due; }
  if (everyChanged){ args.every=every; data.every=every ? every : removeField(); }
  if (untilChanged){ args.until=until; data.until=until ? until : removeField(); }
  const fieldsChanged = name!==it.name || note!==(it.note||'') || editCat!==it.cat || qty!==it.qty || unit!==(it.unit||'') || repeat!==(it.repeat||'') || dueChanged || everyChanged || untilChanged;
  if (!localOnly() && fieldsChanged) change('item.update', args, [{path:P('items/'+id), op:'update', data}]);
  const who = editWho||null;
  if (who!==(it.assignee||null)){
    const p=((peopleCache.get(owner+'/'+listId)||{}).people||[]).find(x=>x.uid===who);
    items.set(id,{...items.get(id), assignee:who, assigneeName:p?p.name:''}); render();
    if (!localOnly()) change('item.assign', {...here(), id, uid:who}, [{path:P('items/'+id), op:'update', data:{assignee:who, assigneeName:p?p.name:''}}]);
  }
};

// ---- render ----
function initials(id){
  if(!id) return '';
  const n = names[id]; if(!n) return '•';
  if (id===me) return t('me');
  return n.split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase();
}
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
const CHECK_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function itemRow(it){
  const row = el('div','item'+(it.done?' done':''));
  const chk = el('button','check'); chk.innerHTML=CHECK_SVG; chk.setAttribute('aria-label', t(it.done?'uncheck':'check',{name:it.name}));
  const ro = !canEdit(); if (ro){ chk.disabled=true; row.classList.add('ro'); }
  chk.onclick=()=>toggle(it.id);
  const body = el('div','body');
  const nm = el('div','name'); nm.textContent = it.name;
  const qt = fmtQty(it, unitLabel, lang);
  if (qt && mode==='tick'){ nm.append(' '); nm.appendChild(el('span','badge',qt)); }
  body.appendChild(nm);
  if (it.note) body.appendChild(el('div','desc',it.note));
  const meta = el('div','meta');
  if (mode==='plan' && showWho() && it.addedBy && names[it.addedBy]) { const w=el('span','who',initials(it.addedBy)); w.title=t('addedBy',{name:names[it.addedBy]}); meta.appendChild(w); }
  if (it.repeat && !isReminders()){
    const due = it.done && it.doneAt ? repeatDue(it.doneAt, it.repeat) : null;
    const r = el('span','repeat', '🔁 '+(due ? t('repeatBack',{when:new Date(due).toLocaleDateString(dateLocale,{weekday:'short', day:'numeric', month:'short'})}) : repeatText(it.repeat)));
    meta.appendChild(r);
  }
  if (isReminders() && it.due && !it.done){
    const over = +it.due < Date.now(), d=el('span','due'+(over?' over':''), '⏰ '+(over ? t('dueOver')+' · ' : '')+fmtDue(it.due)+(it.every ? ' · 🔁 '+everyText(it.every)+(it.until ? ' '+t('everyUntilShort',{time:new Date(+it.until).toLocaleTimeString(dateLocale,{hour:'2-digit', minute:'2-digit'})}) : '') : '')+(okRepeat(it.repeat) ? ' · 📅 '+repeatText(it.repeat) : ''));
    d.title=t('dueTitle',{when:new Date(+it.due).toLocaleString(dateLocale,{dateStyle:'full', timeStyle:'short'})}); meta.appendChild(d);
  } else if (isReminders() && !it.done && !ro){
    // a reminder without a time yet: one tap opens the item with its date and time box ready
    const s=el('button','due-add','⏰ '+t('dueAdd')); s.type='button'; s.title=t('dueAddTitle');
    s.onclick=e=>{ e.stopPropagation(); openEdit(it.id); const d=$('eDue'); if (d){ d.scrollIntoView({block:'center'}); d.focus(); } };
    meta.appendChild(s);
  }
  // reminders: who shared it with me, or who I shared it with
  if (it.from){ const f=el('span','r-from-tag','📨 '+t('rFrom',{name:String(it.from.name||'').split(' ')[0]})); f.title=t('rFromNote',{name:it.from.name||''}); meta.appendChild(f); }
  else if (it.with){ const ns=Object.values(it.with).map(n=>String(n||'').split(' ')[0]).filter(Boolean); const w=el('span','r-with','👥 '+ns.join(t('listSep'))); w.title=t('rSharedWith',{names:Object.values(it.with).join(t('listSep'))}); meta.appendChild(w); }
  if (it.assignee){ const a=el('span','assignee'+(it.assignee===uid?' mine':''), '👤 '+whoLabel(it)); a.title=t('whoGets',{name:it.assignee===uid?t('you'):(it.assigneeName||'')}); meta.appendChild(a); }
  if (it.createdAt){ const cd=el('span','when',fmtShortDate(it.createdAt)); cd.title=fmtCreated(it.createdAt,'createdAt'); meta.appendChild(cd); }
  if (it.done && it.doneBy && names[it.doneBy]) meta.appendChild(el('span',null,'✓ '+(it.doneBy===me?t('you'):names[it.doneBy].split(' ')[0])));
  if (meta.childNodes.length) body.appendChild(meta);
  if (!ro) body.onclick = ()=> mode==='tick' ? toggle(it.id) : openEdit(it.id);
  row.append(chk, body);
  if (it.photo){
    const ph=el('button','item-photo'); ph.type='button'; ph.setAttribute('aria-label', t('photoOf',{name:it.name}));
    const im=document.createElement('img'); im.src=thumbSrc(it.photo.thumb); im.alt=''; im.loading='lazy'; ph.appendChild(im);
    ph.onclick=e=>{ e.stopPropagation(); openItemPhoto(it); };
    row.appendChild(ph);
  }
  if (mode==='plan' && !it.done && !ro && TYPES[curType()].qty){
    const q = el('div','qty');
    // + and − go up and down in whole steps (100 for grams and millilitres); below one step the item goes
    const st = qtyStep(it.unit), down = it.qty>st ? (it.qty%st ? it.qty-it.qty%st : it.qty-st) : 0;
    const minus = el('button',null,'−'); minus.onclick=()=>changeQty(it.id,down);
    const plus = el('button',null,'+'); plus.onclick=()=>changeQty(it.id,it.qty%st ? it.qty-it.qty%st+st : it.qty+st);
    const shown = it.unit ? fmtQty(it, unitLabel, lang) : String(it.qty);
    const qs = el('span', it.unit?'with-unit':null, shown);
    if (!it.unit) qs.textContent = (+it.qty).toLocaleString(isAr?'ar':'en',{maximumFractionDigits:2});
    q.append(minus, qs, plus);
    row.appendChild(q);
  }
  return row;
}

function renderNoLists(){
  const ro=!canEdit(), mine=owner===uid;
  if (!listsLoaded && owner){   // still finding out which lists there are: don't offer "create your first list" yet
    $('summary').textContent = t('loading');
    $('bar').style.width='0'; $('addbar').classList.add('hidden');
    document.body.style.paddingBottom='calc(env(safe-area-inset-bottom) + 24px)';
    const main=$('main'); main.innerHTML=''; main.className=''; main.appendChild(loadingBlock(t('loadingLists'))); return;
  }
  $('summary').textContent = t('noListsSummary');
  $('bar').style.width='0'; document.querySelector('header').classList.add('hidden');
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom='calc(env(safe-area-inset-bottom) + 24px)';
  const main=$('main'); main.innerHTML=''; main.className='';
  const e=el('div','empty no-lists');
  const lg=document.createElement('img'); lg.className='nl-logo'; lg.alt=''; lg.width=96; lg.height=96; lg.setAttribute('data-theme-icon','');
  lg.src='icons/theme-'+((window.TickwiseThemes && window.TickwiseThemes.current()) || 'ocean')+'.svg?v=187'; e.appendChild(lg);
  e.appendChild(el('div','nl-title', mine ? t('noListsTitle') : t('noListsOther',{name:(sharedWithMe.find(x=>x.uid===owner)||{}).name||''})));
  if (!ro){
    e.appendChild(el('div','nl-text', t('noListsText')));
    const b=el('button','btn btn-primary nl-create',t('createFirst')); b.type='button'; b.id='createFirstList'; b.setAttribute('aria-haspopup','dialog'); b.onclick=openNewMenu;
    e.appendChild(b);
  }
  main.appendChild(e);
}
// ---- search ----
let itemQuery='';
// v81: the home page (every list, notebook and budget) is the first page; a list opens from there
let homeView=true, homeQuery='', openedOnce=false;
// forgiving match: ignores case, Arabic vowel marks and the common letter variants (أ إ آ ا, ة ه, ى ي)
function itemMatches(i){ return !itemQuery || matches(i.name+' '+(i.note||''), itemQuery); }
function renderSearchBar(){
  // v142: every open list, notebook and page has its search box always open, with no 🔍 button; ✕ only clears it
  // v160: not while there is nothing to search; it stays while it has words in it, so they can be cleared
  const rp=!homeView && isReminders();
  if (!searchOpen() && itemQuery){ itemQuery=''; otherHits=null; const i=$('itemSearch'); if(i) i.value=''; }
  const si=$('itemSearch'); if (si){ const ph=t(rp ? 'rSearchPh' : hasList() && curType()==='collect' ? 'cSearchPh' : isCircle() ? 'ciSearchPh' : isContacts() ? 'ctSearchPh' : 'searchItemsPh'); if (si.placeholder!==ph) si.placeholder=ph; }
  if (!hasList() && itemSearchOn){ itemSearchOn=false; itemQuery=''; const i=$('itemSearch'); if(i) i.value=''; }
  const bar=$('itemSearchBar'); if(!bar) return;
  bar.classList.toggle('hidden', !searchOpen() || !(itemQuery || anythingToSearch()));
}
// ---- the item search also looks in the other lists you can open ----
let otherHits=null, otherSeq=0, otherCache=null, otherTimer=0;
async function loadOtherItems(){
  const others=allLists().filter(l=>l.id!==listId), key=owner+'|'+listId+'|'+others.map(l=>l.id).join(',');
  if (otherCache && otherCache.key===key && Date.now()-otherCache.at<30000) return otherCache.data;
  const data=new Map();
  await Promise.all(others.map(async l=>{
    try{ const s=await readCollection(collection(listBase(owner,l.id)+'items')); data.set(l.id, s.docs.map(d=>d.data()||{})); }catch(e){}
  }));
  otherCache={key, at:Date.now(), data}; return data;
}
function updateOtherHits(){
  clearTimeout(otherTimer);
  const q=itemQuery, seq=++otherSeq;
  if (!q || !hasList()){ otherHits=null; return; }
  otherTimer=setTimeout(async ()=>{
    const data=await loadOtherItems(); if (seq!==otherSeq || q!==itemQuery) return;
    const hits=[];
    for (const l of allLists()){
      if (l.id===listId) continue;
      const n=(data.get(l.id)||[]).filter(i=>l.type==='contacts' ? contactMatches(i, q) : matches(String(i.name||'')+' '+String(i.note||''), q)).length;
      const byName=matches(l.name+' '+(l.description||''), q);
      if (n || byName) hits.push({l, n});
    }
    otherHits={q, hits}; render();
  }, 250);
}
function otherHitsEl(){
  if (!itemQuery || !otherHits || otherHits.q!==itemQuery || !otherHits.hits.length) return null;
  const w=el('div','also-in'); w.appendChild(el('span','also-h',t('alsoIn')));
  for (const {l,n} of otherHits.hits){
    const b=el('button','chip also-chip'); b.type='button'; b.dataset.list=l.id;
    b.append(listIcon('span','em',l.emoji), document.createTextNode(' '+l.name+(n?' · '+n:'')));
    b.onclick=()=>openListWithSearch(l.id);
    w.appendChild(b);
  }
  return w;
}
function openListWithSearch(id){
  const q=itemQuery;
  if (peopleOnly(allLists().find(l=>l.id===id))) return showPeople(q);
  openList(owner, id);
  itemSearchOn=true; itemQuery=q; const i=$('itemSearch'); if(i) i.value=q;
  renderSearchBar(); render(); updateOtherHits();
}
const searchOpen = () => !homeView && hasList();
// does the open tab have anything in it? History (lists, notebooks and budgets only) has its own entries
function anythingToSearch(){
  const history = mode==='trips' && !(isWeight() || isReminders() || isCollect() || isCircle() || isContacts());
  if (isNotes()) return history ? activity.length>0 : notes.size>0;
  if (history) return trips.some(x=>isBudget() ? x.period : x.items.length);
  return items.size>0;
}
let itemSearchOn=false;
function toggleItemSearch(on){
  itemSearchOn = on===undefined ? !itemSearchOn : on;
  if (!itemSearchOn){ itemQuery=''; otherHits=null; const i=$('itemSearch'); if(i){ i.value=''; if (document.activeElement===i) i.blur(); } }
  else otherCache=null;   // fresh look at the other lists each time search opens
  renderSearchBar(); render();
  if (itemSearchOn) setTimeout(()=>{ const i=$('itemSearch'); if(i) i.focus(); },30);
}
// the "is ready, add your first item/note" hint goes once the new list or notebook has something in it
let readyHint=false;
// the type of the list or notebook on screen, so a "was deleted" message can name the right thing
let shownType='';
// who added an item is shown only when more than one person writes on the list
const showWho = () => owner!==uid || new Set([...items.values()].map(i=>i.addedBy).filter(Boolean)).size>1;
// v80: each section has its own colour (by its place in the list type's sections; "other" is grey)
const CAT_COLORS = ['#2e9e6a','#e8833a','#d9534f','#3b82c4','#a0703c','#d4a017','#8b5cf6','#14a3a3','#d6578f','#5c6ac4','#7a9a2e'];
function catColor(c){
  if (c.id==='other') return '#7d8a93';
  const i = curCats().findIndex(x=>x.id===c.id);
  return CAT_COLORS[Math.max(i,0)%CAT_COLORS.length];
}
// where the pinned top bar + list title end, once the title has stuck
function pinnedBottom(){
  const bar=document.querySelector('.toolbar.topbar'), h=document.querySelector('header');
  const top=bar ? bar.getBoundingClientRect().bottom : 0;
  return h ? Math.max(top, h.getBoundingClientRect().bottom) : top;
}
// the rail button of the section now at the top of the screen is lit, and kept in view in the rail
let railPick=null, railPickSeen=false;
function markRail(){
  const rail=document.querySelector('#main .cat-rail'); if (!rail) return;
  const gs=[...document.querySelectorAll('#main .rail-body .group[data-cat]')]; if (!gs.length) return;
  const lim=pinnedBottom()+48; let cur=0;
  gs.forEach((g,i)=>{ if (g.getBoundingClientRect().top<=lim) cur=i; });
  // at the end of the page a short last section can't reach the top: keep the one that was tapped
  const atEnd = window.innerHeight+window.scrollY >= document.documentElement.scrollHeight-4;
  if (railPick && atEnd){ railPickSeen=true; const k=gs.findIndex(g=>g.dataset.cat===railPick); if (k>=0) cur=k; }
  else if (railPick && (railPickSeen || gs[cur].dataset.cat===railPick)) railPick=null;   // reached it, or scrolled away from the end again
  [...rail.children].forEach((b,i)=>{ b.classList.toggle('on', i===cur); if (i===cur) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current'); });
  const b=rail.children[cur];
  if (b && rail.scrollHeight>rail.clientHeight){
    const top=b.offsetTop, bot=top+b.offsetHeight;
    if (top<rail.scrollTop) rail.scrollTop=top-8; else if (bot>rail.scrollTop+rail.clientHeight) rail.scrollTop=bot-rail.clientHeight+8;
  }
}
// tapping a rail button brings that section to just under the pinned title
function jumpToGroup(g){
  railPick=g.dataset.cat; railPickSeen=false;
  // measured with the slim title, which is the one showing once it gets there
  const slim=document.body.classList.contains('slim'), bar=document.querySelector('.toolbar.topbar'), h=document.querySelector('header');
  setSlim(true);
  const top=Math.max(0, window.scrollY + g.getBoundingClientRect().top - (bar ? bar.getBoundingClientRect().bottom : 0) - h.offsetHeight - 2);
  setSlim(slim);
  const smooth=!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  window.scrollTo({top, behavior: smooth?'smooth':'auto'});
  markRail();   // already at the end of the page: nothing scrolls, so light it now
}
// v80: once the list is scrolled, the title shrinks to one slim line (styles.css body.slim) so the items get
// the screen; at the very top the full title, List/Shop/History tabs and summary come back.
// v90: the space the title gives up stays under it as a margin (it scrolls away with the page), so nothing
// below moves and the page keeps its length. Before, a short list got shorter when the title shrank, the
// browser pulled the page back to the top, the full title came back, and it flickered over and over (iPhone).
// v156: the full title scrolls away with the page, and the slim one takes over just when only its height is left on
// screen. Before, they swapped at fixed distances from the top, so scrolling back up showed that margin as a big
// empty gap (as tall as the full title) between the slim title and a budget's totals.
const SLIM_GUESS=44;
let slimH=0;   // the slim title's height (the lowest seen; 0 until it has shown once)
function setHdh(){
  const h=document.querySelector('header'), st=document.documentElement.style, slim=document.body.classList.contains('slim');
  if (slim && h.offsetHeight) slimH=Math.min(slimH||Infinity, h.offsetHeight);
  st.setProperty('--hdh', h.offsetHeight+'px');
  st.setProperty('--hdp', (slim ? h.offsetHeight : slimH||SLIM_GUESS)+'px');   // where pinned headings and the rail stop: under the slim title
}
function setSlim(want){
  const h=document.querySelector('header'), b=document.body; if (!h) return;
  if (want===b.classList.contains('slim')) return;
  if (want){
    // v157: the space is there before the title shrinks. Measuring without it made the page shorter for a moment, and
    // Safari then moved a short page back up, which brought the full title back: it could never be scrolled to its end
    const before=h.offsetHeight; h.style.marginBottom=before+'px'; b.classList.add('slim');
    h.style.marginBottom=Math.max(0, before-h.offsetHeight)+'px';
  } else { b.classList.remove('slim'); h.style.marginBottom=''; }
  setHdh();   // pinned headings and the rail follow now, not a frame later
}
function slimHeader(){
  const h=document.querySelector('header'), at=$('headerTop'), bar=document.querySelector('.toolbar.topbar'); if (!h || !at || !bar) return;
  // v179: a contact's own page has no title on it: it kept switching between the two sizes while the page scrolled
  if (h.classList.contains('hidden') || document.body.classList.contains('cpage')){ setSlim(false); pinBudget(); return; }
  const slim=document.body.classList.contains('slim');
  // how much of the full title (or of the space it left) is still below the top bar
  const left=at.getBoundingClientRect().top + h.offsetHeight + (parseFloat(h.style.marginBottom)||0) - bar.getBoundingClientRect().bottom;
  setSlim(slim ? left<=h.offsetHeight+4 : left<=(slimH||SLIM_GUESS));   // two limits so it doesn't flicker
  pinBudget();
}
// v156: once a budget's totals have scrolled up out of sight, a short copy (spent, left and the bar) stays under the
// slim title. It hangs below the title, so nothing on the page moves when it comes and goes.
function pinBudget(){
  const pin=$('budgetPin'); if (!pin) return;
  const last=document.querySelector('#main .budget-main .bc-limit') || document.querySelector('#main .budget-main .bc-top');
  pin.classList.toggle('hidden', !(last && document.body.classList.contains('slim') && last.getBoundingClientRect().bottom<=document.querySelector('header').getBoundingClientRect().bottom));
}
// in the slim title, tapping the name goes back to the top (where the List/Shop/History tabs are)
$('title').addEventListener('click', ()=>{ if (document.body.classList.contains('slim')) window.scrollTo({top:0, behavior:'smooth'}); });
let scrollRaf=0;
window.addEventListener('scroll', ()=>{ if (scrollRaf) return; scrollRaf=requestAnimationFrame(()=>{ scrollRaf=0; slimHeader(); markRail(); }); }, {passive:true});
// the page grew or shrank (items added, a list emptied): check the title again
if (window.ResizeObserver) new ResizeObserver(()=>{ if (!scrollRaf) scrollRaf=requestAnimationFrame(()=>{ scrollRaf=0; slimHeader(); markRail(); }); }).observe(document.body);
// the rail fits between the pinned title and the add bar (--hdh, --abh)
if (window.ResizeObserver){
  const hdr=document.querySelector('header'), ab=$('addbar');
  new ResizeObserver(setHdh).observe(hdr);
  new ResizeObserver(()=>document.documentElement.style.setProperty('--abh', ab.offsetHeight+'px')).observe(ab);
}

function render(){
  if (readyHint && (items.size || notes.size)){ readyHint=false; setStatus(''); }
  if (hasList()) shownType=curType();
  const home = homeView && hasList() && allLists().length>0;
  // still finding out which lists there are and the one to open isn't known yet: a loading screen, not a made-up list
  const waitLists = !home && hasList() && !listsLoaded && !allLists().some(l=>l.id===listId);
  // v181: my contacts have no list page of their own: My pocket shows the people
  if (!home && !waitLists && peopleOnly(curList()) && !contactOpen() && (!contactId || itemsSeen)) return showPeople();
  document.body.classList.toggle('home', home);
  // v127: the Reminders page is a page of its own, not a list: no people row, list switcher, tabs or created date
  document.body.classList.toggle('rpage', !home && isReminders() && !!(curList()||{}).builtIn);
  const th=$('tabHome'), tr=$('remBtn');
  if (th){ th.classList.toggle('on', home); th.setAttribute('aria-current', home?'page':'false'); }
  if (tr){ const on=document.body.classList.contains('rpage'); tr.classList.toggle('on', on); tr.setAttribute('aria-current', on?'page':'false'); }
  setShareTab();
  setTimeout(updateRemTab);
  document.querySelector('header').classList.toggle('hidden', !hasList() || home || waitLists);
  const cp=!home && !waitLists && contactOpen();
  document.body.classList.toggle('cpage', !!cp);
  // a person opened from My pocket: ‹ Contacts is the way back, with no list bar above it
  document.body.classList.toggle('cdirect', !!cp && (contactFromHome || peopleOnly(curList())));
  renderSearchBar(); renderFiles();
  if (home) return renderHome();
  if (waitLists){ $('mPlan').parentElement.classList.add('hidden'); return renderNoLists(); }
  // no lists or notebooks yet: no List/Shop/History tabs or progress bar, just the way to make the first one
  $('mPlan').parentElement.classList.toggle('hidden', !hasList());
  if (!hasList()){ $('mTick').classList.remove('hidden'); $('bar').parentElement.classList.add('hidden'); return renderNoLists(); }
  // a notes list has Notes and History instead of the checklist tabs
  const nl = isNotes(), bl = isBudget(), wl = isWeight(), rl = isReminders(), cl = isCollect(), ci = isCircle(), ct = isContacts();
  $('mPlan').textContent = t(nl ? 'tabNotes' : isSplit() ? 'sExpenses' : bl ? 'tabEntries' : wl ? 'wTab' : rl ? 'rTab' : cl || ci || ct ? 'cTab' : 'tabList');
  $('mTick').classList.toggle('hidden', nl || bl || wl || rl || cl || ci || ct);
  $('mHist').classList.toggle('hidden', wl || rl || cl || ci || ct);
  // one tab alone (a weight tracker, a money collection, a savings circle, contacts) looks like a button: no tab row then
  $('mPlan').parentElement.classList.toggle('hidden', wl || cl || ci || ct);
  $('bar').parentElement.classList.toggle('hidden', nl);
  $('addAmount').classList.toggle('hidden', !bl);
  // a budget has Spending and History: amounts with a name, added up (see "budgets" below)
  $('titleCount').textContent=''; updateSwitchSub();
  if (!wl) $('addInput').inputMode='';
  if (bl) return renderBudget();
  if (wl) return renderWeight();
  if (cl) return renderCollect();
  if (ci) return renderCircle();
  if (ct) return cp ? renderContact(cp) : renderContacts();
  if (rl) return renderReminders();
  if (nl){
    if (mode==='tick') mode='plan';
    $('mPlan').classList.toggle('on', mode!=='trips'); $('mHist').classList.toggle('on', mode==='trips');
    ensureNotes(); return renderNotes();
  }
  if ($('catPick').dataset.type!==curType()) renderCatPick();
  const every = [...items.values()];
  const all = itemQuery ? every.filter(itemMatches) : every;
  const todo = all.filter(i=>!i.done), done = all.filter(i=>i.done && !i.repeat), waitingBack = all.filter(i=>i.done && i.repeat);
  const allTodo = every.filter(i=>!i.done), allDone = every.filter(i=>i.done && !i.repeat);   // ticked repeating items wait apart
  const waiting = !itemsSeen && !every.length;   // the list hasn't arrived yet (nothing kept on this phone)
  $('summary').textContent = every.length ? tw('summary',{todo:allTodo.length, done:allDone.length}) : t(waiting ? 'loading' : 'nothingYet');
  $('titleCount').textContent = every.length ? $('summary').textContent.split(' · ')[0] : '';
  updateSwitchSub();
  $('mTick').textContent = tw('tabTick'); $('addInput').placeholder = tw('addPlaceholder');
  $('bar').style.width = (allTodo.length+allDone.length) ? (allDone.length/(allTodo.length+allDone.length)*100)+'%' : '0'; $('bar').parentElement.classList.remove('over');
  $('mPlan').classList.toggle('on', mode==='plan');
  $('mTick').classList.toggle('on', mode==='tick');
  $('mHist').classList.toggle('on', mode==='trips');
  const ro = !canEdit();
  $('addbar').classList.toggle('hidden', mode!=='plan' || ro);
  document.body.style.paddingBottom = (mode!=='plan' || ro) ? 'calc(env(safe-area-inset-bottom) + 24px)' : '';

  // v80: a rail of coloured section buttons sits beside the items (styles.css "cat-rail"), v81: even with one section
  const groups = todo.length ? groupBySection(todo, curCats(), lang) : [];
  const railed = (mode==='plan' || mode==='tick') && !itemQuery && !waiting && groups.length>0;
  const main = $('main'); main.innerHTML=''; main.className = (mode==='tick'?'tick':'') + (railed?' railed':'');
  let box = main, rail = null;
  if (railed){
    rail = el('nav','cat-rail'); rail.setAttribute('aria-label', t('catRail'));
    box = el('div','rail-body'); main.append(rail, box);
  }
  if (ro) roNote(box);
  if (waiting && !itemQuery){ box.appendChild(loadingBlock(t('loadingList'))); return; }
  if (mode==='trips'){ renderHistory(main); return; }
  if (itemQuery){
    box.appendChild(el('div','label search-count', t('searchCount',{n:all.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) box.appendChild(oh);
    if (!all.length){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); box.appendChild(e); return; }
  }

  if (mode==='plan' && !ro && !itemQuery){
    const inList = new Set(todo.map(i=>i.name.toLowerCase()));
    const quick = recent.filter(r=>!inList.has(r.name.toLowerCase())).slice(0,15);
    if (quick.length){
      box.appendChild(el('div','label',t('addAgain')));
      const chips = el('div','chips');
      for (const r of quick){
        const c=el('button','chip','+ '+r.name);
        c.onclick=()=>{ const keep=pickedCat; pickedCat=r.cat; addItem(r.name); pickedCat=keep; };
        chips.appendChild(c);
      }
      box.appendChild(chips);
    }
    // suggested items for this kind of list (hidden once the list is well under way)
    const shown = new Set([...inList, ...quick.map(r=>r.name.toLowerCase())]);
    const sug = typeSuggestions().filter(([n])=>!shown.has(n.toLowerCase())).slice(0,10);
    if (!quick.length && sug.length && todo.length<8){
      box.appendChild(el('div','label',tl('suggestions')));
      const chips = el('div','chips sug');
      for (const [n,c] of sug){
        const b=el('button','chip','+ '+n);
        b.onclick=()=>{ const keep=pickedCat; pickedCat=c; addItem(n); pickedCat=keep; };
        chips.appendChild(b);
      }
      box.appendChild(chips);
    }
  }

  // a recipe pasted in becomes items (shopping lists)
  if (mode==='plan' && !ro && !itemQuery && curType()==='shopping'){
    const rb=el('button','recipe-btn','🍲 '+t('recipeBtn')); rb.type='button'; rb.id='recipeBtn'; rb.onclick=()=>openRecipe('');
    box.appendChild(rb);
  }
  if (!all.length){
    const e = el('div','empty'); e.innerHTML='<b>🧺</b>';
    e.appendChild(document.createTextNode(ro ? t('emptyRo') : mode==='tick' ? t('emptyTick') : t('emptyPlan')));
    box.appendChild(e); return;
  }

  if (todo.length){
    for (const {cat:c, items:list} of groups){
      const g = el('div','group');
      const gh = el('div','gh');
      gh.append(el('span','gh-ic',c.e), el('span','gh-nm',catLabel(c)), el('span','n',String(list.length)));
      g.appendChild(gh);
      list.forEach(i=>g.appendChild(itemRow(i)));
      box.appendChild(g);
      if (rail){
        g.style.setProperty('--c', catColor(c)); g.dataset.cat=c.id;
        const b = el('button','rail-btn'); b.type='button'; b.style.setProperty('--c', catColor(c));
        b.append(el('span','rail-ic',c.e), el('span','rail-nm',catLabel(c)), el('b','rail-n',String(list.length)));
        b.setAttribute('aria-label', t('catRailGo',{name:catLabel(c), n:list.length}));
        b.onclick=()=>jumpToGroup(g);
        rail.appendChild(b);
      }
    }
  } else if (mode==='tick' && !itemQuery){
    const e = el('div','empty'); e.innerHTML='<b>🎉</b>'; e.appendChild(document.createTextNode(tw('allDone')));
    box.appendChild(e);
  }

  if (done.length){
    box.appendChild(el('div','label',tw('inCart',{n:done.length})));
    const g = el('div','group');
    done.sort(byName(lang)).forEach(i=>g.appendChild(itemRow(i)));
    box.appendChild(g);
    const clr = el('button','clear',t('clearChecked')); clr.onclick=clearDone;
    if (!ro && !itemQuery) box.appendChild(clr);
  }
  // ticked repeating items wait here until their day, then come back to the list
  if (waitingBack.length){
    box.appendChild(el('div','label',t('repeatComingBack',{n:waitingBack.length})));
    const g = el('div','group repeat-wait');
    waitingBack.sort((a,b)=>repeatDue(a.doneAt,a.repeat)-repeatDue(b.doneAt,b.repeat)).forEach(i=>g.appendChild(itemRow(i)));
    box.appendChild(g);
  }
  if (rail) markRail();
}

function fmtDate(ts){
  const d=new Date(ts), now=new Date();
  const day = d.toDateString()===now.toDateString() ? t('today')
    : d.toDateString()===new Date(now-864e5).toDateString() ? t('yesterday')
    : d.toLocaleDateString(dateLocale,{weekday:'short', day:'numeric', month:'short', year: d.getFullYear()===now.getFullYear()?undefined:'numeric'});
  return {day, time:d.toLocaleTimeString(dateLocale,{hour:'numeric', minute:'2-digit'})};
}
function readd(list){
  if(!canEdit()) return viewOnly();
  const keep=pickedCat; let n=0;
  for (const it of list){ pickedCat=it.cat; addParsed({name:it.name, qty:it.qty||1, unit:it.unit||'', note:it.note||''}); n++; }
  pickedCat=keep;
  setStatus(itemsAdded(n));
}
function renderHistory(main){
  if (!trips.some(t=>t.items.length)){
    const e = el('div','empty'); e.innerHTML='<b>🧾</b>';
    e.appendChild(document.createTextNode(t('noTrips')));
    main.appendChild(e); return;
  }
  // quick stats
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
  const thisMonth = trips.filter(x=>x.at>=monthStart.getTime()).length;
  const counts = {};
  for (const tr of trips) for (const i of tr.items) { const k=i.name.toLowerCase(); counts[k]=(counts[k]||{name:i.name,n:0}); counts[k].n++; }
  const top = Object.values(counts).sort((a,b)=>b.n-a.n)[0];
  const stats = el('div','stats');
  const st=(v,l)=>{ const d=el('div','stat'); d.appendChild(el('b',null,v)); d.appendChild(el('span',null,l)); return d; };
  stats.append(st(String(trips.filter(x=>x.items.length).length),tw('statTrips')), st(String(thisMonth),t('statMonth')), st(top?top.name:'—',tw('statTop')));
  main.appendChild(stats);

  const shownTrips = itemQuery ? trips.map(x=>({...x, items:x.items.filter(itemMatches)})).filter(x=>x.items.length) : trips.filter(x=>x.items.length);
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCountHist',{n:shownTrips.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
    if (!shownTrips.length){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e); return; }
  }
  for (const tr of shownTrips.slice(0,60)){
    const {day,time} = fmtDate(tr.at);
    const open = !!itemQuery;
    const card = document.createElement('details'); card.className='trip'; if (open) card.open=true;
    const sum = document.createElement('summary');
    const dt = el('div','date'); dt.appendChild(el('b',null,day));
    const who = [...new Set(tr.items.map(i=>i.by).filter(Boolean))].map(n=>n===me?t('you'):n);
    dt.appendChild(el('span',null, time + (who.length ? t('by')+who.join(t('and')) : '')));
    sum.append(dt, el('span','count', itemsCount(tr.items.length)), el('span','chev','›'));
    card.appendChild(sum);
    const rows = el('div','rows');
    for (const i of tr.items){
      const r = el('div','hrow');
      r.appendChild(el('span',null,catOf(i.cat).e));
      const qt = fmtQty(i, unitLabel, lang), n = el('span','n', i.name + (qt?' '+qt:''));
      if (i.note){ n.appendChild(document.createElement('br')); n.appendChild(el('small',null,i.note)); }
      r.appendChild(n);
      if (canEdit()){ const b = el('button',null,t('addOne')); b.onclick=()=>readd([i]); r.appendChild(b); }
      rows.appendChild(r);
    }
    const again = el('button','again',t('addAll',{n:tr.items.length}));
    again.onclick=()=>{ readd(tr.items); mode='plan'; try{localStorage.setItem('listsMode',mode)}catch(e){} render(); };
    if (canEdit()) rows.appendChild(again);
    card.appendChild(rows);
    main.appendChild(card);
  }
}

function renderCatPick(){
  const box=$('catPick'), cats=curCats(), ty=curType(); box.innerHTML='';
  if (box.dataset.type!==ty){ box.dataset.type=ty; if (!cats.some(c=>c.id===pickedCat)) pickedCat=null; }
  if (cats.length<2){ box.classList.add('hidden'); return; } box.classList.remove('hidden');
  // v149: budgets have many categories: the add bar shows Auto (with its guess), the few used most in this budget and
  // "More", which opens the sheet with every category and a search box
  box.classList.toggle('cat-few', isBudget());
  if (isBudget()){
    const typed=$('addInput').value.trim(), guess = typed ? catOf(guessCat(typed)) : null;
    const auto=el('button','chip cat-auto'+(pickedCat===null?' on':'')); auto.type='button'; auto.id='catAutoChip';
    auto.textContent = t('auto') + (pickedCat===null && guess && guess.id!=='other' ? ' · '+guess.e+' '+catLabel(guess) : '');
    auto.onmousedown=e=>e.preventDefault(); auto.onclick=()=>{ pickedCat=null; renderCatPick(); };
    box.appendChild(auto);
    const top=topCats(3); if (pickedCat && !top.includes(pickedCat)) top.unshift(pickedCat);
    for (const id of top){ const c=catOf(id);
      const b=el('button','chip cat-chip'+(pickedCat===id?' on':''), c.e+' '+catLabel(c)); b.type='button'; b.dataset.cat=id;
      if (pickedCat===id) b.style.setProperty('--c', catColor_(id));
      b.onmousedown=e=>e.preventDefault(); b.onclick=()=>{ pickedCat = pickedCat===id ? null : id; renderCatPick(); syncAdding(); };
      box.appendChild(b); }
    const more=el('button','chip cat-more',t('catMore')); more.type='button'; more.id='catBtn';
    more.setAttribute('aria-haspopup','dialog'); more.onmousedown=e=>e.preventDefault();   // the keyboard stays up
    more.onclick=()=>openCatSheet({ current:pickedCat, auto:true, onPick:id=>{ pickedCat=id; renderCatPick(); syncAdding(); } });
    box.appendChild(more);
    return;
  }
  const auto=el('button','chip'+(pickedCat===null?' on':''),t('auto'));
  auto.onclick=()=>{pickedCat=null; renderCatPick();}; box.appendChild(auto);
  for (const c of cats){
    const b=el('button','chip'+(pickedCat===c.id?' on':''), c.e+' '+catLabel(c));
    b.type='button'; b.onclick=()=>{pickedCat=c.id; renderCatPick();};
    box.appendChild(b);
  }
}

// the categories used most in the open budget (most amounts first), topped up with everyday ones
const CAT_DEFAULTS=['b_food','b_dining','b_coffee','b_transport','b_fuel','b_bills','b_kids','b_shopping'];
function topCats(n){
  const count=new Map(), ty=curType();
  for (const e of items.values()){ if (e.pay) continue; const c=entryCat(e, ty); if (c!=='other') count.set(c,(count.get(c)||0)+1); }
  const ids=[...count].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).filter(id=>curCats().some(c=>c.id===id));
  for (const d of CAT_DEFAULTS) if (ids.length<n && !ids.includes(d)) ids.push(d);
  return ids.slice(0,n);
}
// ---- v146: the category sheet: every budget category as a tile, with a search that also knows the words that pick
// each one ("petrol" finds Fuel); "Auto" lets the name choose ----
let catQuery='';
function closeCatSheet(){ const s=$('catSheet'); if(s) s.remove(); catQuery=''; }
function openCatSheet(o){
  closeCatSheet();
  const wrap=el('div','sheet cat-sheet'); wrap.id='catSheet'; wrap.onclick=e=>{ if(e.target===wrap) closeCatSheet(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('catChoose'));
  const top=el('div','sheet-top'); top.appendChild(el('h3',null,t('catChoose')));
  const x=el('button','sheet-x','✕'); x.type='button'; x.setAttribute('aria-label',t('close')); x.onclick=closeCatSheet; top.appendChild(x);
  const i=document.createElement('input'); i.id='catSearch'; i.type='search'; i.enterKeyHint='search'; i.autocomplete='off';
  i.placeholder=t('catSearchPh'); i.setAttribute('aria-label',t('catSearchPh'));
  const grid=el('div','cat-grid');
  const kw=(TYPES[curType()]||{}).kw||{};
  const pick=id=>{ closeCatSheet(); o.onPick(id); };
  const fill=()=>{
    grid.innerHTML='';
    if (o.auto && !catQuery){
      const a=el('button','cat-tile auto'+(o.current===null?' on':'')); a.type='button'; a.dataset.cat='';
      a.append(el('span','ct-em','✨'), el('span','ct-l',t('catAuto')), el('small','ct-s',t('catAutoHint'))); a.onclick=()=>pick(null); grid.appendChild(a);
    }
    const tile=c=>{ const b=el('button','cat-tile'+(o.current===c.id?' on':'')); b.type='button'; b.dataset.cat=c.id; b.style.setProperty('--c', catColor_(c.id));
      b.append(el('span','ct-em',c.e), el('span','ct-l',catLabel(c))); b.onclick=()=>pick(c.id); return b; };
    if (catQuery){
      const shown=curCats().filter(c=>matches(catLabel(c)+' '+((kw.en||{})[c.id]||'')+' '+((kw.ar||{})[c.id]||'')+' '+tBoth('cat_'+c.id), catQuery));
      for (const c of shown) grid.appendChild(tile(c));
      if (!shown.length) grid.appendChild(el('div','empty cat-none',t('catNone')));
      return;
    }
    // v149: the most used first; the rest only after "Show all categories"
    const top=topCats(o.auto ? 7 : 8); if (o.current && !top.includes(o.current)) top.unshift(o.current);
    for (const id of top) grid.appendChild(tile(catOf(id)));
    const rest=curCats().filter(c=>!top.includes(c.id));
    if (!allOpen){
      const m=el('button','cat-all',t('catShowAll',{n:curCats().length})); m.type='button'; m.id='catShowAll';
      m.onclick=()=>{ allOpen=true; fill(); }; grid.appendChild(m);
    } else {
      grid.appendChild(el('div','u-label cat-h',t('catAllH')));
      for (const c of rest) grid.appendChild(tile(c));
    }
  };
  let allOpen=false;
  i.oninput=()=>{ catQuery=i.value.trim(); fill(); };
  box.append(top, i, grid); wrap.appendChild(box); document.body.appendChild(wrap); fill();
}
// the category button follows the name as it is typed (✨ Auto · ☕ Coffee & snacks)
$('addInput').addEventListener('input', ()=>{ if (isBudget() && pickedCat===null) renderCatPick(); });

// the section chips under the add box show only while adding (box focused, something typed or a section picked)
function syncAdding(){ const bar=$('addbar'), ins=bar.contains(document.activeElement);
  bar.classList.toggle('adding', ins || !!$('addInput').value || pickedCat!==null ); }
$('addbar').addEventListener('focusin', syncAdding);
$('addbar').addEventListener('focusout', ()=>setTimeout(syncAdding, 300));
$('addInput').addEventListener('input', syncAdding);
// pasting several lines (a recipe, a list from a message) offers them as separate items
$('addInput').addEventListener('paste', e=>{
  const txt=(e.clipboardData||window.clipboardData)?.getData('text')||'';
  if (isBudget() || txt.split(/\r?\n/).filter(x=>x.trim()).length<2) return;
  e.preventDefault(); openRecipe(txt);
});
// ---- offline: changes wait on this phone and go up once the internet is back ----
// a small pill says so while offline or while changes are waiting; "All changes sent" once they're up
let pendingN=0, pendingShown=false, pendingTimer=null;
function renderPending(){
  let pill=$('syncPill');
  const off = navigator.onLine===false, show = off || (pendingN>0 && pendingShown);
  if (!show){ if (pill){ pill.remove(); if (pendingShown && !off) setStatus('✓ '+t('syncDone')); } pendingShown=false; return; }
  pendingShown=true;
  if (!pill){ pill=el('div','sync-pill'); pill.id='syncPill'; pill.setAttribute('role','status'); document.body.appendChild(pill); }
  pill.classList.toggle('off', off);
  pill.textContent = (off ? '☁️ '+t('syncOffline') : '⏳ '+t('syncSending')) + (pendingN ? ' · '+t('syncWaiting',{n:pendingN}) : '');
}
// a change that goes up within 3 seconds shows nothing
function pendingChanged(n){
  pendingN=n;
  clearTimeout(pendingTimer);
  if (n>0 && !pendingShown && navigator.onLine!==false){ pendingTimer=setTimeout(()=>{ if (pendingN>0){ pendingShown=true; renderPending(); } }, 3000); return; }
  renderPending();
}
addEventListener('online', renderPending); addEventListener('offline', renderPending);

// ---- recipe (or any pasted lines) → items, each one can be left out ----
let recipe=null;
function closeRecipe(){ recipe=null; const w=$('recipeSheet'); if(w) w.remove(); }
function openRecipe(text){
  if(!canEdit()) return viewOnly();
  closeRecipe();
  recipe={text, skip:new Set()};
  const wrap=el('div','sheet recipe-sheet'); wrap.id='recipeSheet'; wrap.onclick=e=>{ if(e.target===wrap) closeRecipe(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
  box.appendChild(el('h3',null,t('recipeTitle')));
  box.appendChild(el('p','sub',t('recipeSub')));
  const ta=document.createElement('textarea'); ta.id='recipeText'; ta.rows=6; ta.value=text; ta.placeholder=t('recipePh');
  ta.oninput=()=>{ recipe.text=ta.value; recipe.skip.clear(); renderRecipeList(); };
  box.appendChild(ta);
  box.appendChild(el('div','recipe-list')).id='recipeList';
  const row=el('div','row');
  const c=el('button',null,t('cancel')); c.type='button'; c.onclick=closeRecipe;
  const ok=el('button','primary',''); ok.type='button'; ok.id='recipeAdd'; ok.onclick=addRecipe;
  row.append(c, ok); box.appendChild(row);
  wrap.appendChild(box); document.body.appendChild(wrap);
  renderRecipeList();
  setTimeout(()=>{ if (!text) ta.focus(); }, 100);
}
function renderRecipeList(){
  if (!recipe) return;
  const found=parseRecipe(recipe.text), box=$('recipeList'); box.innerHTML='';
  if (found.length) box.appendChild(el('div','label',t('recipeFound',{n:found.length})));
  found.forEach((it,i)=>{
    const r=el('label','recipe-row'+(recipe.skip.has(i)?' off':''));
    const cb=document.createElement('input'); cb.type='checkbox'; cb.checked=!recipe.skip.has(i);
    cb.onchange=()=>{ cb.checked ? recipe.skip.delete(i) : recipe.skip.add(i); r.classList.toggle('off', !cb.checked); countRecipe(found); };
    const tx=el('span','rr-tx'); tx.appendChild(el('b',null,it.name));
    const q=fmtQty(it, unitLabel, lang); if (q) tx.appendChild(el('span','rr-q',' '+q));
    if (it.note) tx.appendChild(el('small',null,it.note));
    r.append(cb, el('span','rr-ic',catOf(guessCat(it.name)).e), tx); box.appendChild(r);
  });
  countRecipe(found);
}
function countRecipe(found){
  const n=found.filter((_,i)=>!recipe.skip.has(i)).length, b=$('recipeAdd');
  b.textContent = n ? t('recipeAdd',{n}) : t('add'); b.disabled = !n;
}
function addRecipe(){
  if (!recipe) return;
  const list=parseRecipe(recipe.text).filter((_,i)=>!recipe.skip.has(i));
  closeRecipe();
  const keep=pickedCat; pickedCat=null;
  for (const it of list) addParsed(it);
  pickedCat=keep;
  if (list.length) setStatus(itemsAdded(list.length));
}
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && recipe) closeRecipe(); });
$('addForm').addEventListener('submit', e=>{ e.preventDefault();
  if (isWeight()) return submitWeighIn();
  if (isReminders()) return submitReminder();
  if (isBudget()) return submitEntry();
  const v=$('addInput').value; $('addInput').value=''; addItem(v); pickedCat=null; renderCatPick(); $('addInput').focus(); });
$('mPlan').onclick=()=>{mode='plan'; try{localStorage.setItem('listsMode',mode)}catch(e){} render();};
$('mTick').onclick=()=>{mode='tick'; try{localStorage.setItem('listsMode',mode)}catch(e){} render();};
$('mHist').onclick=()=>{mode='trips'; render();};


// ---- budgets: lists of type "budget" hold amounts with a name, added up against an optional limit ----
// Entries are items with an amount (entry.add / entry.update; deleting uses items.remove like any item).
// "Start a new month" (budget.close) files the entries in History as one period with its total and starts again at 0,
// for the month picked there (saved on the list as month and monthFrom; see budgetPeriod).
// Split costs (type "split") use the same entries, without a limit or months: each entry has who paid,
// the total is shared equally and "Settle up" (budget.close) files them in History once everyone is even.
const isBudget = () => hasList() && !!TYPES[curType()].budget;
const isSplit = () => hasList() && curType()==='split';
const ecat = it => entryCat(it, curType());   // an entry's category (guessed from its name when it was never chosen)
const numLocale = isAr ? 'ar-u-nu-latn' : 'en';
const money = (v, l) => fmtAmount(v, numLocale, ((l||curList()||{}).currency)||'');
// v145: amount boxes put in thousands commas as you type ("1,250.50"); the cursor stays after the same digit
function amountBox(inp, skip){
  if (!inp || inp.dataset.grouped) return; inp.dataset.grouped='1';
  inp.addEventListener('input', e=>{
    if (skip && skip()) return;
    const v=inp.value, at=inp.selectionStart ?? v.length;
    const digitsBefore=normDigits(v.slice(0, at)).replace(/[^\d.٫]/g,'').length;
    // a comma just typed, or a pasted "62,50", is the decimal point; a comma left after deleting a digit is not
    const whole=(e.data && e.data.length>1) || e.inputType==='insertFromPaste' || e.inputType==='insertReplacementText';
    const dec=e.data===',' || e.data==='٫' || (whole && /^[+-]?\d+,\d{1,2}$/.test(normDigits(v).trim())), nv=groupAmount(v, dec); if (nv===v) return;
    inp.value=nv;
    let i=0, seen=0; const want=digitsBefore+(dec && v.slice(0, at).includes(',') && !v.includes('.') ? 1 : 0); while (i<nv.length && seen<want){ if (/[\d.]/.test(nv[i])) seen++; i++; }
    try{ inp.setSelectionRange(i, i); }catch(_){}
  });
}
for (const id of ['addAmount','colAmount','expAmount','payAmount']) amountBox($(id));
amountBox($('eAmount'), ()=>isWeight());   // the same box holds a weight on weight trackers: no commas there
let budgetConfirm=false, newMonthPick=null;   // newMonthPick: the month chosen in "Start a new month" (null = the suggested one)
const monthName = d => d.toLocaleDateString(dateLocale,{month:'long'});
const monthDate = key => new Date(+key.slice(0,4), +key.slice(5)-1, 1);
function addEntry(name, amount, split){
  if (!hasList()) return;
  if (!canEdit()) return viewOnly();
  name=String(name||'').trim().slice(0,120); if (!name) return;
  // the category picked in the add bar, or guessed from the name
  const cat=pickedCat || guessCat(name), catSet=!!pickedCat;
  const data={name, amount, note:'', qty:1, cat, done:false, addedBy:me||null, doneBy:null, createdAt:Date.now()};
  if (catSet) data.catSet=true;
  const args={id:null, name, amount, cat};
  if (catSet) args.catSet=true;
  // split costs: someone else paid
  if (isSplit() && split && split.paid && split.paid!==uid){
    const p=peopleNow().find(x=>x.uid===split.paid);
    if (p){ data.paidBy=p.name; data.paidByUid=p.uid; args.paidBy=p.uid; }
  }
  // split costs: shared by only some people
  if (isSplit() && split && split.forUids){ const ps=forPeople(split.forUids); if (ps.length){ data.forUids=ps.map(p=>p.uid); data.forNames=ps.map(p=>p.name); args.forUids=data.forUids; } }
  if (localOnly()){ const id='l'+Date.now(); items.set(id,{id,...data}); render(); return; }
  const ref=db.collection('items').doc();
  items.set(ref.id,{id:ref.id,...data}); render();
  change('entry.add', {...here(), ...args, id:ref.id}, [{path:P('items/'+ref.id), op:'set', data}]);
}
// the add bar of a budget: a name and an amount ("Coffee 12.5" typed in the name box works too)
function submitEntry(){
  const ni=$('addInput'), ai=$('addAmount'), rawA=ai.value.trim();
  let name=ni.value.trim(), amount=null;
  if (rawA){ amount=parseAmount(rawA); if (amount===null){ setStatus(t('badAmount'), true); ai.focus(); return; } }
  else { const sp=splitEntryText(name); if (!sp) return; name=sp.name; amount=sp.amount; }
  if (!name){ ni.focus(); return; }
  if (amount===null){ ai.focus(); if (!ai.dataset.hinted){ ai.dataset.hinted='1'; setStatus(t('needAmount')); } return; }
  addEntry(name, amount);
  ni.value=''; ai.value=''; pickedCat=null; renderCatPick(); ni.focus();
}
function saveEntryEdit(){
  const id=editing, it=items.get(id); if(!it) return closeEdit();
  const name=$('eName').value.trim()||it.name, note=$('eNote').value.trim(), amount=parseAmount($('eAmount').value);
  if (amount===null){ setStatus(t('badAmount'), true); $('eAmount').focus(); return; }
  const cat=editCat||'other', paid=(it.paidByUid||null), excluded=!$('eCount').checked;
  closeEdit();
  const exChanged = excluded!==!!it.excluded;
  if (name===it.name && note===(it.note||'') && amount===it.amount && cat===it.cat && !exChanged) return;
  const p=((peopleCache.get(owner+'/'+listId)||{}).people||[]).find(x=>x.uid===paid);
  const paidBy = paid ? (p?p.name:'') : '';
  // a category saved from the edit sheet counts as chosen, "Other" too
  const nx={...it,name,note,amount,cat,catSet:true,paidBy,paidByUid:paid}; if (excluded) nx.excluded=true; else delete nx.excluded;
  items.set(id,nx); render();
  const args={...here(), id, name, note, amount, cat}, data={name,note,amount,cat,catSet:true};
  if (exChanged){ args.excluded=excluded; data.excluded=excluded ? true : removeField(); setStatus(t(excluded?'bLeftOutDone':'bCountedDone',{name})); }
  if (!localOnly()) change('entry.update', args, [{path:P('items/'+id), op:'update', data}]);
}
// a payment and who shares an expense go to History with the entry
const splitExtra = i => ({...(i.pay ? {pay:true, paidTo:i.paidTo||''} : {}), ...(Array.isArray(i.forNames) && i.forNames.length ? {forNames:[...i.forNames]} : {})});
// rest (v183, budgets only): the amounts go to History and no new month starts; the budget waits (paused on its list)
// until someone starts one or adds an amount
function startNewMonth(rest){
  if (!canEdit()) return viewOnly();
  const all=[...items.values()], l=curList()||{}; if (!all.length) return l.paused ? startPaused(l) : undefined;
  const S=budgetSummary(all, l.limit), now=Date.now(), pid=String(now), key='p-'+pid;
  const kept={}; for (const i of all) kept[i.id]={name:i.name, amount:i.amount, note:i.note||'', by:i.addedBy||null, at:i.createdAt||now, cat:i.cat||'other', paidBy:i.paidBy||i.addedBy||null, ...(i.excluded ? {excluded:true} : {}), ...splitExtra(i)};
  const data={kind:'period', day:dayKey(now), at:now, from:Math.min(...all.map(i=>i.createdAt||now)), total:S.total, limit:S.limit, closedBy:me||null, items:kept};
  // the month it starts (split costs have no months)
  const month=isSplit() || rest===true ? null : newMonthPick || newMonthChoices(l, trips, all).suggested;
  const on=month ? {month, monthFrom:dayKey(now), paused:false} : {month:'', monthFrom:'', paused:true};
  if (!isSplit()) lists=lists.map(x=>x.id===listId ? {...x, ...on} : x);
  trips=[{id:key, at:now, period:true, from:data.from, total:S.total, limit:S.limit, closedBy:me||'', items:all.map(i=>({key:i.id, name:i.name, amount:i.amount, note:i.note||'', by:i.addedBy, at:i.createdAt||now, cat:i.cat||'other', paidBy:i.paidBy||i.addedBy||'', ...(i.excluded ? {excluded:true} : {}), ...splitExtra(i)}))}, ...trips];
  for (const i of all) items.delete(i.id);
  budgetConfirm=false; newMonthPick=null; render(); window.scrollTo(0,0); setStatus(isSplit() ? t('sSettleDone') : !month ? t('bRestDone') : t('newMonthDone',{month:monthName(monthDate(month))}));
  if (localOnly()) return;
  change('budget.close', {...here(), id:pid, day:dayKey(now), ...(month ? {month} : isSplit() ? {} : {pause:true})}, [...all.map(i=>({path:P('items/'+i.id), op:'delete'})), {path:P('trips/'+key), op:'set', data},
    ...(isSplit() ? [] : [monthOp(month, now)])]);
}
const monthOp=(month, now)=>({path:'ulists/'+owner+'/lists/'+listId, op:'merge', data: month ? {month, monthFrom:dayKey(now), paused:removeField()} : {month:removeField(), monthFrom:removeField(), paused:true}});
// a resting budget starts this month: there is nothing to file
function startPaused(l){
  const now=Date.now(), month=newMonthChoices(l, trips, []).suggested;
  lists=lists.map(x=>x.id===listId ? {...x, month, monthFrom:dayKey(now), paused:false} : x);
  render(); setStatus(t('bStarted',{month:monthName(monthDate(month))}));
  if (!localOnly()) change('budget.close', {...here(), id:String(now), day:dayKey(now), month}, [monthOp(month, now)]);
}
function fmtShortDate(ts){ const d=new Date(ts); return d.toLocaleDateString(dateLocale,{day:'numeric', month:'short', year: d.getFullYear()===new Date().getFullYear()?undefined:'numeric'}); }
function entryRow(it){
  const ro=!canEdit(), row=el('div','item entry'+(ro?' ro':'')+(it.amount<0?' money-in':'')+(it.excluded?' excluded':''));
  const body=el('div','body');
  const c=catOf(ecat(it)), pay=isPayment(it);
  if (pay) row.classList.add('payment');
  const nm=el('div','name'); nm.append(el('span','e-cat',pay?'💸':c.e), ' '+(pay ? payText(it) : it.name)); body.appendChild(nm);
  if (it.note) body.appendChild(el('div','desc',it.note));
  const meta=el('div','meta');
  // left out of the totals: still listed, greyed, with a tag (people who can edit get the switch beside the amount instead)
  if (it.excluded && ro) meta.appendChild(el('span','x-tag',t('bLeftOutTag')));
  // split costs: who paid (whoever added it, unless someone else was picked)
  if (isSplit() && !pay){ const pb=it.paidBy||it.addedBy||''; if (pb) meta.appendChild(el('span','paid-by',t('paidByShort',{name:(it.paidByUid?it.paidByUid===uid:pb===me)?t('you'):pb.split(' ')[0]}))); }
  // split costs: shared by only some people
  if (isSplit() && !pay && Array.isArray(it.forNames) && it.forNames.length) meta.appendChild(el('span','for-who',t('forShort',{names:it.forNames.map(n=>n===me?t('you'):n.split(' ')[0]).join(', ')})));
  if (it.createdAt){ const cd=el('span','when',fmtShortDate(it.createdAt)); cd.title=fmtCreated(it.createdAt,'createdAt'); meta.appendChild(cd); }
  if (it.addedBy && names[it.addedBy]){ const w=el('span','who',initials(it.addedBy)); w.title=t('addedBy',{name:names[it.addedBy]}); meta.appendChild(w); }
  if (meta.childNodes.length) body.appendChild(meta);
  if (!ro){ body.onclick=()=>openEdit(it.id); body.tabIndex=0; body.setAttribute('role','button'); body.onkeydown=e=>{ if(e.key==='Enter') openEdit(it.id); }; }
  const amt=el('div','amt', (it.amount<0?'+':'')+money(Math.abs(it.amount))); amt.dir='ltr';
  // a payment between people has no count switch (it's never spending)
  if (ro || pay){ row.append(body, amt); return row; }
  // a small switch under the amount: counted in the totals, or left out (one tap, for everyone sharing it)
  const col=el('div','amt-col'), on=!it.excluded;
  const sw=el('button','cnt-sw'+(on?' on':'')); sw.type='button'; sw.setAttribute('role','switch'); sw.setAttribute('aria-checked',String(on));
  sw.setAttribute('aria-label', t('bCountLabel')+': '+it.name); sw.dataset.id=it.id;
  sw.append(el('i','cnt-track'), el('span','cnt-txt', t(on?'bCountedTag':'bLeftOutTag')));
  sw.onclick=e=>{ e.stopPropagation(); setCounted(it.id, !on); };
  col.append(amt, sw); row.append(body, col);
  return row;
}
// v182: the month is over and nobody started a new one: how it ended, and a button that starts the next
function monthOverNote(l, every, S, B, month, ro){
  const w=el('div','bc-pace '+(S.over?'over':'ok')); w.id='budgetEnded'; w.setAttribute('role','status');
  w.appendChild(el('b',null,t('bEndTitle',{month})));
  w.appendChild(el('p',null, S.limit===null ? t('bEndTotal',{total:money(S.total)})
    : S.over ? t('bEndOver',{pct:B.pct, over:money(-S.left)}) : t('bEndLeft',{pct:B.pct, left:money(S.left)})));
  if (ro || itemQuery) return w;
  const next=monthName(monthDate(newMonthChoices(l, trips, every).suggested));
  w.appendChild(el('p',null,t('bEndHint')));
  // v183: three ways on: start the next month, only file this one, or put the whole budget away (its owner)
  if (!budgetConfirm) monthChoices(w, l, [
    ['newMonthBtn', '▶️', t('bStartMonth',{month:next}), t('bStartSub',{month}), askNewMonth],
    ['restBtn', '🕘', t('bRest'), t('bRestSub',{month}), ()=>askNewMonth('rest')]]);
  return w;
}
function monthChoices(w, l, rows){
  if (owner===uid) rows.push(['endArchiveBtn', '📦', t('bArchive'), t('bArchiveSub'), ()=>archiveList(curList(), true)]);
  const box=el('div','bc-choices');
  rows.forEach(([id, icon, name, sub, go], i)=>{
    const b=el('button','bc-choice'+(i ? '' : ' main')); b.type='button'; b.id=id; b.onclick=()=>go();
    const ic=el('span','bc-ci',icon); ic.setAttribute('aria-hidden','true');
    const tx=el('span','bc-ct'); tx.append(el('b',null,name), el('small',null,sub)); b.append(ic, tx); box.appendChild(b);
  });
  w.appendChild(box);
}
// v183: the last month is in History and no new one was started
function restingNote(l, ro){
  const w=el('div','bc-pace ok'); w.id='budgetResting'; w.setAttribute('role','status');
  w.appendChild(el('b',null,t('bRestTitle')));
  if (ro || itemQuery){ w.appendChild(el('p',null,t('bRestTextRo'))); return w; }
  const next=monthName(monthDate(newMonthChoices(l, trips, []).suggested));
  w.appendChild(el('p',null,t('bRestText',{month:next})));
  monthChoices(w, l, [['newMonthBtn', '▶️', t('bStartMonth',{month:next}), t('bStartRestSub'), startNewMonth]]);
  return w;
}
function renderBudget(){
  const ro=!canEdit(), l=curList()||{}, every=[...items.values()];
  const shown = itemQuery ? every.filter(itemMatches) : every;
  const sp_=isSplit(), S=budgetSummary(every, sp_ ? null : l.limit);
  const waiting = !itemsSeen && !every.length;
  if (mode==='tick') mode='plan';
  $('summary').textContent = waiting ? t('loading')
    : sp_ ? t('sSummary',{n:expensesCount(every.filter(e=>!isPayment(e)).length), total:money(S.total)})
    : S.limit===null ? t('bSummary',{n:entriesCount(every.length), total:money(S.total)})
    : S.over ? t('bSummaryOver',{over:money(-S.left), limit:money(S.limit)})
    : t('bSummaryLeft',{left:money(S.left), limit:money(S.limit)});
  // v143: the budget card has its own bar, so the header's bar stays hidden (it showed the same thing twice)
  $('bar').parentElement.classList.add('hidden'); const per=budgetPeriod(l, trips, new Date(), every), B=budgetLevel(S, new Date(), per);
  $('mPlan').classList.toggle('on', mode!=='trips'); $('mHist').classList.toggle('on', mode==='trips');
  $('addInput').placeholder=t('addEntryPh'); $('addAmount').placeholder=t('addAmountPh');
  // the category chips (and for split costs who paid) show under the add box while adding, like a list's sections
  if ($('catPick').dataset.type!==curType()) renderCatPick();
  // split costs add through "+ Add expense" (a form), not the add bar
  $('addbar').classList.toggle('hidden', mode==='trips' || ro || sp_);
  document.body.style.paddingBottom = (mode==='trips' || ro) ? 'calc(env(safe-area-inset-bottom) + 24px)' : sp_ ? 'calc(env(safe-area-inset-bottom) + 96px)' : '';
  const main=$('main'); main.innerHTML=''; main.className='budget';
  if (ro) roNote(main);
  if (waiting && !itemQuery){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  if (mode==='trips') return renderPeriods(main);
  if (sp_) return renderSplit(main, every, shown, S);

  // the totals: spent, and with a limit also what's left (or how much over) with a bar
  const card=el('section','budget-card budget-main'+(S.over?' over':'')+(B?' lvl-'+B.level:'')); card.setAttribute('aria-label', $('summary').textContent);
  const top=el('div','bc-top');
  const sp=el('div','bc-spent'); sp.append(el('span',null,t(S.limit===null?'bTotal':'bSpent')), el('b',null,money(S.total))); sp.lastChild.dir='ltr';
  top.appendChild(sp);
  if (S.limit!==null){
    const lf=el('div','bc-left'); lf.append(el('span',null,t(S.over?'bOver':'bLeft')), el('b',null,money(Math.abs(S.left)))); lf.lastChild.dir='ltr';
    top.appendChild(lf);
  }
  card.appendChild(top);
  if (S.limit!==null){
    const bar=el('div','bc-bar'); const fill=el('i'); fill.style.width=(S.ratio*100)+'%'; bar.appendChild(fill); card.appendChild(bar);
    const lim=el('div','bc-limit'), ll=el('span',null,t('bLimit')+': '); const lb=el('b',null,money(S.limit)); lb.dir='ltr'; ll.appendChild(lb); lim.appendChild(ll);
    // "12% spent", coloured like the bar (green, orange near the limit, red near or over it)
    const pc=el('span','bc-pct', t('bPctSpent',{n:B.pct})); pc.id='budgetPct'; lim.appendChild(pc);
    card.appendChild(lim);
  } else if (owner===uid){
    const b=el('button','bc-set',t('bSetLimit')); b.type='button'; b.id='setLimitBtn'; b.onclick=()=>{ openListSheet(curList()); setTimeout(()=>{ const i=$('lLimit'); if(i) i.focus(); },160); };
    card.appendChild(b);
  }
  // spending faster than the month is going: say so, with what normal spending would be by today and a daily amount to stay within the limit
  const pace=budgetPace(S, new Date(), per), month=monthName(per.first);
  // how long the month still runs: "26 days left in December"; before a month started early has begun, "37 days left until the end of January"
  const daysLeft=new Date()<per.first ? daysToEndText(per.left, month) : daysLeftText(per.left, month);
  // the note: green when on track, orange when spending faster than planned, red once over the limit
  // which month an older budget is on is known once its past months are here: no note for that moment
  const known=!!l.month || tripsSeen || localOnly();
  const resting=!!l.paused && !every.length;
  if (resting) card.appendChild(restingNote(l, ro));
  else if (per.ended && known) card.appendChild(monthOverNote(l, every, S, B, month, ro));
  else if (pace && known){
    const kind = S.over ? 'over' : pace.ahead ? 'ahead' : 'ok';
    const w=el('div','bc-pace'+(kind==='ahead'?'':' '+kind)); w.id='budgetPace'; w.setAttribute('role','status');
    w.appendChild(el('b',null,t({over:'bPaceOverTitle', ahead:'bPaceTitle', ok:'bPaceOkTitle'}[kind])));
    if (kind==='over'){ const ov=el('p',null); ov.append(t('bPaceOverBy')+' '); const ob=el('b',null,money(-S.left)); ob.dir='ltr'; ov.appendChild(ob); w.appendChild(ov); }
    w.appendChild(el('p',null, per.early ? t('bPaceTextEarly',{pct:pace.spentPct, days:daysLeft}) : t('bPaceText',{pct:pace.spentPct, left:pace.left, days:pace.days, month})));
    const n=el('p',null); n.append(t('bPaceNormal')+' '); const nb=el('b',null,money(pace.normal)+' ('+pace.normalPct+'%)'); nb.dir='ltr'; n.appendChild(nb); w.appendChild(n);
    if (kind==='over') w.appendChild(el('p',null,t('bPaceOverTip')));
    else { const dd=el('p',null); dd.append(t(kind==='ahead'?'bPaceDaily':'bPaceOkDaily')+' '); const db=el('b',null,money(pace.daily)); db.dir='ltr'; dd.append(db, ' '+t('bPaceDailyEnd')); w.appendChild(dd); }
    card.appendChild(w);
  }
  leftOutLine(card, every, ro);
  if (known && !per.ended && !resting){ const dl=el('div','bc-days', '🗓️ '+daysLeft); dl.id='budgetDays'; card.appendChild(dl); }
  main.appendChild(card);
  if (per.ended && known && budgetConfirm && !ro && !itemQuery) main.appendChild(newMonthBox(l, every, S));
  // the short copy that stays under the slim title (see pinBudget)
  const pin=$('budgetPin'); pin.className='budget-pin hidden'+(B?' lvl-'+B.level:''); pin.innerHTML='';
  const pr=el('div','bp-row'), part=(label, v, cls)=>{ const s=el('span',cls,label+' '), b=el('b',null,money(v)); b.dir='ltr'; s.appendChild(b); pr.appendChild(s); };
  part(t(S.limit===null?'bTotal':'bSpent'), S.total);
  if (S.limit!==null) part(t(S.over?'bOver':'bLeft'), Math.abs(S.left), 'bp-left');
  pin.appendChild(pr);
  if (S.limit!==null){ const pb=el('div','bp-bar'), pf=el('i'); pf.style.width=(S.ratio*100)+'%'; pb.appendChild(pf); pin.appendChild(pb); }
  pinBudget();

  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
    if (!shown.length){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e); return; }
  }
  // names used before: tapping one puts it in the add bar, ready for its amount
  if (!ro && !itemQuery) addAgainChips(main, every);
  if (!shown.length){ const e=el('div','empty'); e.innerHTML='<b>💰</b>'; e.appendChild(document.createTextNode(t(ro?'emptyBudgetRo':'emptyBudget'))); main.appendChild(e); return; }
  if (!itemQuery){ const cc=budgetCatsCard(every); if (cc) main.appendChild(cc); }
  entriesGroup(main, every, shown, '💰');
  if (!itemQuery){ const xb=el('button','clear export-btn','⬇️ '+t('exportExcel')); xb.type='button'; xb.id='exportBtn'; xb.onclick=exportBudget; main.appendChild(xb); }
  if (ro || itemQuery) return;
  // once the month is over its note has the button, and the question opens under the totals
  if (per.ended) return;
  if (budgetConfirm) main.appendChild(newMonthBox(l, every, S));
  else {
    const b=el('button','clear new-month','🗓️ '+t('newMonth')); b.type='button'; b.id='newMonthBtn'; b.onclick=()=>askNewMonth();
    main.appendChild(b);
  }
}
const askNewMonth=how=>{ budgetConfirm=how==='rest' ? 'rest' : true; newMonthPick=null; render(); const y=$('newMonthYes'); if(y){ y.focus({preventScroll:true}); y.closest('.confirm').scrollIntoView({block:'center'}); } };
// "Start a new month": the question, with the months to choose from
// (or "Move to History": the same without a month)
function newMonthBox(l, every, S){
  const rest=budgetConfirm==='rest';
  const c=el('div','confirm budget-confirm'); c.appendChild(el('div',null,t(rest ? 'bRestConfirm' : 'newMonthConfirm',{n:entriesCount(every.length), total:money(S.total)})));
  if (!rest){
    // which month starts: this one or the next (the one after the month the budget is on is picked already)
    const ch=newMonthChoices(l, trips, every), picked=newMonthPick||ch.suggested;
    c.appendChild(el('div','nm-label',t('newMonthWhich')));
    const seg=el('div','u-seg nm-months'); seg.setAttribute('role','group'); seg.setAttribute('aria-label',t('newMonthWhich'));
    for (const m of ch.months){ const b=el('button','seg-b'+(m===picked?' on':''),monthName(monthDate(m))); b.type='button'; b.dataset.month=m; b.setAttribute('aria-pressed',String(m===picked)); b.onclick=()=>{ newMonthPick=m; render(); }; seg.appendChild(b); }
    c.appendChild(seg);
  }
  const r=el('div','row2');
  const no=el('button','btn',t('cancel')); no.type='button'; no.onclick=()=>{ budgetConfirm=false; render(); };
  const yes=el('button','btn btn-primary',t(rest ? 'bRest' : 'newMonthYes')); yes.type='button'; yes.id='newMonthYes'; yes.onclick=()=>startNewMonth(rest);
  r.append(no,yes); c.appendChild(r);
  return c;
}
// names used before: tapping one puts it in the add bar, ready for its amount
function addAgainChips(main, every){
  const here_=new Set(every.map(i=>nameKey(i.name)));
  const quick=recent.filter(r=>!here_.has(nameKey(r.name))).slice(0,12);
  if (!quick.length) return;
  main.appendChild(el('div','label',t('addAgain')));
  const chips=el('div','chips');
  for (const r of quick){ const c=el('button','chip','+ '+r.name); c.type='button'; c.onclick=()=>{ $('addInput').value=r.name; const a=$('addAmount'); a.focus(); }; chips.appendChild(c); }
  main.appendChild(chips);
}
// ---- split costs: what each person paid, shared equally, and who pays whom ----
// ---- reminders (v126): one built-in Reminders page per person, ulists/{me}/lists/reminders, made by the server the
// first time it's needed. Each item is a reminder: what, when (due), how often again (every, until). The phone
// reminder itself is sent by the server (Push/Reminders.cs). One reminder can be shared with chosen people: each
// gets a copy on their own page (from = who sent it), which only its sender can change.
const isReminders = () => hasList() && curType()==='reminders';
// the next whole hour, as the time a new reminder starts from
const nextHour = () => { const d=new Date(); d.setMinutes(0,0,0); d.setHours(d.getHours()+1); return d.getTime(); };
let remindersChecked=false;
// opens my Reminders page (making it first if I have none yet), then runs then()
function openRemindersPage(then){
  if (!uid) return;
  if (!lists.some(l=>l.id==='reminders')){
    const data={name:'Reminders', emoji:'⏰', description:'', type:'reminders', builtIn:true, createdAt:Date.now()};
    pendingLists.add('reminders'); remindersChecked=true;
    serverAct('reminders.ensure', {}, [{path:'ulists/'+uid+'/lists/reminders', op:'set', data}]).catch(err=>{ pendingLists.delete('reminders'); handleWriteError(err); });
    lists=[...lists.filter(l=>l.id!=='reminders'), parseList('reminders', data)];
  }
  homeView=false; homeQuery='';
  if (owner!==uid || listId!=='reminders') openList(uid, 'reminders'); else { renderLists(); render(); }
  window.scrollTo(0,0);
  if (then) setTimeout(then, 0);
}
// Reminders lists made in v125 move into the page (the server does it, then removes those lists)
function moveOldReminders(){
  if (remindersChecked || owner!==uid || !lists.some(l=>l.type==='reminders' && l.id!=='reminders')) return;
  remindersChecked=true;
  serverAct('reminders.ensure', {}, []).catch(()=>{ remindersChecked=false; });
}
// v128: a new reminder starts on the day picked in the calendar: the next hour today, 9:00 on another day
function remNewDue(){ const ds=remDay(); return ds===dayStart(Date.now()) ? nextHour() : ds+9*3600000; }
// + New > Reminder
function newReminder(name){ openRemindersPage(()=>openNewReminder(name)); }
// the reminder sheet for one that doesn't exist yet: it's made when saved
function openNewReminder(name){
  if (!isReminders() || !canEdit()) return;
  openEdit(null, {id:null, name:name||'', note:'', cat:'other', qty:1, due:remNewDue(), done:false});
  setTimeout(()=>{ const f=name ? $('eDue') : $('eName'); if (f){ f.scrollIntoView({block:'center'}); f.focus(); } },60);
}
// the add bar on the Reminders page: what to remember, then the sheet opens for when
function submitReminder(){
  const ni=$('addInput'), name=ni.value.trim().slice(0,120); if (!name) return;
  if (!canEdit()) return viewOnly();
  ni.value='';
  openNewReminder(name);
}
// a saved new reminder: added like any item (the sheet's other changes follow as an update)
function addReminderItem(name, note){
  const data={name, qty:1, unit:'', cat:'other', note, done:false, addedBy:me||null, doneBy:null, createdAt:Date.now()};
  let id;
  if (localOnly()){ id='l'+Date.now(); items.set(id,{id,...data}); }
  else {
    id=db.collection('items').doc().id;
    items.set(id,{id,...data});
    change('item.add', {...here(), id, name, qty:1, cat:'other', note}, [{path:P('items/'+id), op:'set', data}]);
  }
  return id;
}
// ---- share one reminder: the people I share with or who share with me ----
function shareReminder(id, uids){
  const people=reminderPeople(), w={};
  for (const u of uids){ const p=people.find(x=>x.uid===u); w[u]=p ? p.name : ''; }
  const it=items.get(id); if (it){ const n={...it}; if (uids.length) n.with=w; else delete n.with; items.set(id,n); render(); }
  if (!localOnly()) change('reminder.share', {...here(), id, uids}, [{path:P('items/'+id), op:'update', data:{with:uids.length ? w : removeField()}}]);
  setStatus(t(uids.length ? 'rShared' : 'rUnshared',{n:uids.length}));
}
let editShare=null;   // Set of uids while the sheet is open on one of my reminders
const reminderPeople = () => sharePeople().filter(p=>!p.pending);
function renderEditShare(){
  const box=$('eShare'), people=reminderPeople(); box.innerHTML='';
  $('eShareHint').textContent=t(people.length ? 'rShareHint' : 'rShareNone');
  for (const p of people){
    const on=editShare.has(p.uid), b=el('button','chip'+(on?' on':''), (on?'✓ ':'')+(p.name||'•')); b.type='button'; b.dataset.uid=p.uid;
    b.setAttribute('aria-pressed', on?'true':'false');
    b.onclick=()=>{ if (editShare.has(p.uid)) editShare.delete(p.uid); else editShare.add(p.uid); renderEditShare(); };
    box.appendChild(b);
  }
}
function renderReminders(){
  const ro=!canEdit(), every=[...items.values()], waiting=!itemsSeen && !every.length, now=Date.now();
  if (mode!=='plan') mode='plan';
  const R=reminderSummary(every, now);
  $('summary').textContent = waiting ? t('loading') : !every.length ? t('nothingYet') : t('rSummary',{open:R.open, done:R.done});
  $('titleCount').textContent = every.length ? $('summary').textContent.split(' · ')[0] : ''; updateSwitchSub();
  $('bar').parentElement.classList.add('hidden');
  $('mPlan').classList.add('on'); $('mHist').classList.remove('on');
  $('addInput').placeholder=t('rAddPh'); $('addInput').oninput=null;
  $('addAmount').classList.add('hidden'); $('catPick').classList.add('hidden'); $('catPick').dataset.type='';
  $('addbar').classList.toggle('hidden', ro);
  document.body.style.paddingBottom = ro ? 'calc(env(safe-area-inset-bottom) + 24px)' : '';
  const main=$('main'); main.innerHTML=''; main.className='reminders';
  if (ro) roNote(main);
  if (waiting){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  const shown = itemQuery ? every.filter(itemMatches) : every;
  if (itemQuery) main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
  if (!shown.length){ const e=el('div','empty'); e.innerHTML='<b>⏰</b>'; e.appendChild(document.createTextNode(t(itemQuery ? 'noMatches' : ro ? 'rEmptyRo' : 'rEmpty'))); main.appendChild(e); return; }
  if (itemQuery){   // searching: every match, grouped by when
    for (const [key, list] of reminderGroups(shown, now)) main.appendChild(remGroup(key, list));
    return;
  }
  // v128: a week strip that opens into a month, the missed ones pinned, then the picked day as a timeline
  main.appendChild(remCalendar(every, now));
  const G=new Map(reminderGroups(every, now));
  if (G.has('rOverdue')) main.appendChild(remGroup('rOverdue', G.get('rOverdue')));
  const ds=remDay(), day=remindersOn(every, ds, now), g=el('div','group r-group r-dayg'); g.dataset.sec='rDay';
  const gh=el('div','gh'); gh.append(el('span','gh-nm',remDayName(ds)), el('span','n',String(day.length)));
  g.appendChild(gh);
  if (!day.length){
    const e=el('div','r-day-empty', t('rDayEmpty')); g.appendChild(e);
    if (!ro){ const b=el('button','r-day-add','+ '+t('rDayAdd')); b.type='button'; b.id='rDayAdd'; b.onclick=()=>openNewReminder(''); e.appendChild(b); }
  }
  const tl=el('div','r-tl');
  for (const {it, at} of day){
    const r=el('div','r-tli'); r.append(el('span','r-time', new Date(at).toLocaleTimeString(dateLocale,{hour:'numeric', minute:'2-digit'})), itemRow(it));
    tl.appendChild(r);
  }
  if (day.length) g.appendChild(tl);
  main.appendChild(g);
  // on today, what's coming after today follows, so nothing hides behind the calendar
  const keys = ds===dayStart(now) ? ['rLater','rNoTime','rDone'] : ['rNoTime','rDone'];
  for (const key of keys) if (G.has(key)) main.appendChild(remGroup(key, G.get(key)));
}
function remGroup(key, list){
  const g=el('div','group r-group'); g.dataset.sec=key;
  const gh=el('div','gh'); gh.append(el('span','gh-nm',t(key)), el('span','n',String(list.length)));
  g.appendChild(gh); list.forEach(i=>g.appendChild(itemRow(i))); return g;
}
// ---- v128: the Reminders calendar ----
let remSel=null, remMonth=false;   // the picked day (its start), and whether the whole month shows
const remDay = () => remSel===null ? dayStart(Date.now()) : remSel;
const WEEK_FIRST = isAr ? 0 : 1;   // the week starts on Sunday in Arabic, Monday in English
function remDayName(ds){
  const today=dayStart(Date.now()), full=new Date(ds).toLocaleDateString(dateLocale,{weekday:'long', day:'numeric', month:'long'});
  return ds===today ? t('rToday')+' · '+full : ds===addDays(today,1) ? t('rTomorrow')+' · '+full : full;
}
function remPick(ds){ remSel=ds; render(); }
function remCalendar(every, now){
  const today=dayStart(now), sel=remDay(), box=el('div','r-cal'+(remMonth?' month':'')); box.id='rCal';
  const head=el('div','rc-head');
  const mb=el('button','rc-mon'); mb.type='button'; mb.id='rCalMonth'; mb.setAttribute('aria-expanded', remMonth?'true':'false');
  mb.append(el('span',null,new Date(sel).toLocaleDateString(dateLocale,{month:'long', year:'numeric'})), el('span','rc-caret',remMonth?'▴':'▾'));
  mb.title=t(remMonth ? 'rCalWeek' : 'rCalMonth'); mb.onclick=()=>{ remMonth=!remMonth; render(); };
  const nav=el('div','rc-nav');
  if (sel!==today){ const tb=el('button','rc-today',t('rCalToday')); tb.type='button'; tb.id='rCalToday'; tb.onclick=()=>remPick(today); nav.appendChild(tb); }
  const step=n=>{ if (!remMonth) return remPick(addDays(sel, 7*n)); const d=new Date(sel); d.setDate(1); d.setMonth(d.getMonth()+n); const m=d.getTime(); remPick(new Date(today).getMonth()===d.getMonth() && new Date(today).getFullYear()===d.getFullYear() ? today : m); };
  const pv=el('button','rc-arrow','‹'); pv.type='button'; pv.id='rCalPrev'; pv.setAttribute('aria-label',t(remMonth?'rCalPrevMonth':'rCalPrevWeek')); pv.onclick=()=>step(-1);
  const nx=el('button','rc-arrow','›'); nx.type='button'; nx.id='rCalNext'; nx.setAttribute('aria-label',t(remMonth?'rCalNextMonth':'rCalNextWeek')); nx.onclick=()=>step(1);
  nav.append(pv, nx); head.append(mb, nav); box.appendChild(head);
  const cell=(ds, cls, dots)=>{
    const d=new Date(ds), b=el('button',cls+(ds===sel?' on':'')+(ds===today?' today':'')+(dots.has(dayKey(ds))?' has':'')); b.type='button'; b.dataset.day=dayKey(ds);
    b.setAttribute('aria-pressed', ds===sel?'true':'false'); b.setAttribute('aria-label', d.toLocaleDateString(dateLocale,{weekday:'long', day:'numeric', month:'long'}));
    b.onclick=()=>remPick(ds); return b;
  };
  if (!remMonth){
    const w0=weekStart(sel, WEEK_FIRST), dots=reminderDays(every, w0, 7), row=el('div','rc-week');
    for (let k=0, ds=w0; k<7; k++, ds=addDays(ds,1)){
      const b=cell(ds,'rc-day',dots); b.append(el('small',null,new Date(ds).toLocaleDateString(dateLocale,{weekday:'short'})), el('b',null,String(new Date(ds).getDate().toLocaleString(numLocale))), el('i'));
      row.appendChild(b);
    }
    box.appendChild(row);
  } else {
    const first=new Date(sel); first.setDate(1); const m0=dayStart(first.getTime()), g0=weekStart(m0, WEEK_FIRST);
    const last=addDays(new Date(first.getFullYear(), first.getMonth()+1, 1).getTime(), -1), weeks=Math.ceil((Math.round((last-g0)/86400000)+1)/7);
    const dots=reminderDays(every, g0, weeks*7), grid=el('div','rc-month');
    for (let k=0, ds=g0; k<7; k++, ds=addDays(ds,1)) grid.appendChild(el('span','rc-wd',new Date(ds).toLocaleDateString(dateLocale,{weekday:'narrow'})));
    for (let k=0, ds=g0; k<weeks*7; k++, ds=addDays(ds,1)){
      const b=cell(ds,'rc-cell'+(new Date(ds).getMonth()!==first.getMonth()?' out':''),dots); b.append(el('b',null,String(new Date(ds).getDate().toLocaleString(numLocale))), el('i'));
      grid.appendChild(b);
    }
    box.appendChild(grid);
  }
  return box;
}

// ---- weight tracker: lists of type "weight" hold dated weigh-ins (items with a weight, a day and a short note) ----
// The list record keeps the unit (kg or lb), the starting weight and an optional goal; going down or up toward
// the goal both work (weightSummary in list-logic.js). The wording stays encouraging and never gives health advice.
const isWeight = () => hasList() && curType()==='weight';
// weights read in the page's own direction ("87.6 كغ" in Arabic)
const wDir = isAr ? 'rtl' : 'ltr';
const wUnit = l => ((l||curList()||{}).unit==='lb') ? 'lb' : 'kg';
const wUnitText = l => t(wUnit(l)==='lb' ? 'wLb' : 'wKg');
const wfmt = (v, l) => fmtWeight(v, numLocale, wUnitText(l));
// a change with its arrow: "↓ 0.6 kg"
const wChange = (v, l) => (v<0 ? '↓ ' : v>0 ? '↑ ' : '') + wfmt(Math.abs(v), l);
function fmtDay(day){ const [y,m,d]=String(day||'').split('-').map(Number); if(!y) return ''; return fmtShortDate(new Date(y, m-1, d).getTime()); }
function addWeighIn(weight, note, day){
  if (!hasList()) return;
  if (!canEdit()) return viewOnly();
  note=String(note||'').trim().slice(0,120); day=day||dayKey(Date.now());
  const data={name:note, weight, day, qty:1, cat:'other', done:false, addedBy:me||null, doneBy:null, createdAt:Date.now()};
  if (localOnly()){ const id='l'+Date.now(); items.set(id,{id,...data}); render(); return; }
  const ref=db.collection('items').doc();
  items.set(ref.id,{id:ref.id,...data}); render();
  change('weighin.add', {...here(), id:ref.id, weight, day, note}, [{path:P('items/'+ref.id), op:'set', data}]);
}
// the add bar: "82.4", or "82.4 after the gym" (Arabic digits too); the weigh-in is for today
let bigOk=null;   // a big jump typed twice in a row is meant
function submitWeighIn(){
  const ni=$('addInput'), raw=ni.value.trim(); if (!raw) return;
  const weight=parseWeight(raw);
  if (weight===null){ setStatus(t('wBadWeight'), true); ni.focus(); return; }
  const l=curList()||{}, ref=weightJump(weight, [...items.values()], l.start);
  if (ref!==null && bigOk!==weight){ bigOk=weight; setStatus(t('wBigJump',{w:wfmt(weight), ref:wfmt(ref)}), true); ni.focus(); return; }
  bigOk=null;
  const w={weight, note:''};
  addWeighIn(w.weight, w.note);
  ni.value=''; ni.focus();
  setStatus(t('wAdded',{w:wfmt(w.weight)}));
}
function openWeighInEdit(it){
  editing=it.id;
  $('eTitle').textContent=t('wEditTitle');
  for (const x of ['eName','eNameLabel','eCatsBox','eQtyBox','eRepeatBox','eDueBox','ePhotoBox','eWhoBox','eCountBox']) $(x).classList.add('hidden');
  $('eAmountBox').classList.remove('hidden'); $('eAmountBox').querySelector('label').textContent=t('wWeightLabel',{unit:wUnitText()});
  $('eAmount').value=String(it.weight);
  $('eDayBox').classList.remove('hidden'); $('eDay').value=it.day||dayKey(it.createdAt||Date.now()); $('eDay').max=dayKey(Date.now());
  $('eNoteLabel').textContent=t('wNoteLabel'); $('eNote').value=it.name||''; $('eNote').placeholder=t('wNotePh');
  $('eCreated').classList.add('hidden');
  $('sheet').classList.remove('hidden');
}
function saveWeighInEdit(){
  const id=editing, it=items.get(id); if(!it) return closeEdit();
  const weight=parseWeight($('eAmount').value);
  if (weight===null){ setStatus(t('wBadWeight'), true); $('eAmount').focus(); return; }
  const day=/^\d{4}-\d{2}-\d{2}$/.test($('eDay').value) ? $('eDay').value : (it.day||dayKey(Date.now()));
  const note=$('eNote').value.trim().slice(0,120);
  closeEdit();
  if (weight===it.weight && day===it.day && note===(it.name||'')) return;
  items.set(id,{...it, weight, day, name:note}); render();
  if (!localOnly()) change('weighin.update', {...here(), id, weight, day, note}, [{path:P('items/'+id), op:'update', data:{weight, day, name:note}}]);
}
function renderWeight(){
  const ro=!canEdit(), l=curList()||{}, every=[...items.values()];
  const W=weightSummary(every, l.start, l.goal, l.aim), waiting=!itemsSeen && !every.length;
  if (mode!=='plan') mode='plan';
  $('summary').textContent = waiting ? t('loading') : !W.count ? t('wSummaryNone')
    : W.reached ? t('wSummaryReached',{w:wfmt(W.current)}) : W.toGo!==null ? t('wSummaryGoal',{w:wfmt(W.current), n:wfmt(W.toGo)}) : t('wSummary',{w:wfmt(W.current)});
  $('bar').parentElement.classList.add('hidden'); // v143: the weight card has its own bar
  $('mPlan').classList.add('on'); $('mHist').classList.remove('on');
  $('addInput').placeholder=t('wAddPh',{unit:wUnitText()}); $('addInput').inputMode='decimal';
  // only a number: digits (Arabic ones too) and one decimal point
  $('addInput').oninput=()=>{ if (!isWeight()) return; const i=$('addInput'), v=i.value.replace(/[^0-9٠-٩.,٫]/g,''); if (v!==i.value) i.value=v; };
  $('addAmount').classList.add('hidden'); $('catPick').classList.add('hidden'); $('catPick').dataset.type='';
  $('addbar').classList.toggle('hidden', ro);
  document.body.style.paddingBottom = ro ? 'calc(env(safe-area-inset-bottom) + 24px)' : '';
  const main=$('main'); main.innerHTML=''; main.className='budget weight';
  if (ro) roNote(main);
  if (waiting){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  main.appendChild(weightCard(W, l, ro));
  if (W.count) main.appendChild(weightChart(W, l));
  const shown = (itemQuery ? W.weighIns.filter(itemMatches) : W.weighIns);
  if (!W.count){ const e=el('div','empty'); e.innerHTML='<b>'+SCALE_SVG+'</b>'; e.appendChild(document.createTextNode(t(ro?'wEmptyRo':'wEmpty'))); main.appendChild(e); return; }
  const sec=el('section','weigh-list'); sec.appendChild(el('h4','w-h',t('wHistory')+' · '+W.count));
  // newest first, each with the change from the one before it
  const prevOf=new Map(); W.weighIns.forEach((w,i)=>prevOf.set(w.id, i ? W.weighIns[i-1].weight : null));
  const many=new Set(W.weighIns.map(w=>w.addedBy)).size>1;
  for (const w of shown.slice().reverse()) sec.appendChild(weighInRow(w, prevOf.get(w.id), W, ro, many));
  main.appendChild(sec);
}
function weightCard(W, l, ro){
  const card=el('section','budget-card weight-card'+(W.reached?' reached':'')); card.id='weightCard'; card.setAttribute('aria-label', $('summary').textContent);
  const top=el('div','bc-top');
  const cur=el('div','bc-spent'); cur.append(el('span',null,t('wCurrent')), el('b',null,W.current!==null?wfmt(W.current):'–')); cur.lastChild.dir=wDir; cur.lastChild.id='wCurrent';
  top.appendChild(cur);
  if (W.change!==null && W.count){
    const good=weightGood(W.change, W.lose);
    const ch=el('span','w-change'+(good===true?' good':good===false?' away':''), W.change ? t('wSinceLast',{n:wChange(W.change)}) : t('wNoChange')); ch.id='wChange';
    top.appendChild(ch);
  }
  card.appendChild(top);
  // start · since start · goal (or to go)
  const stats=el('div','w-stats');
  const stat=(k, v, id, cls)=>{ const d=el('div','w-stat'+(cls?' '+cls:'')); d.append(el('span',null,t(k)), el('b',null,v)); d.lastChild.dir=wDir; if(id) d.id=id; stats.appendChild(d); };
  stat('wStart', W.start!==null ? wfmt(W.start) : '–', 'wStart');
  if (W.total!==null && W.count) stat('wSoFar', W.total ? wChange(W.total) : wfmt(0), 'wSoFar', (W.moved>0?'good':''));
  if (W.goal!==null){ stat('wGoal', wfmt(W.goal), 'wGoalStat'); stat('wToGoLabel', W.reached ? t('wToGoDone') : wfmt(W.toGo), 'wToGo', W.reached?'good':''); }
  card.appendChild(stats);
  if (W.goal!==null){
    const bar=el('div','bc-bar'); const fill=el('i'); fill.style.width=(W.pct||0)+'%'; bar.appendChild(fill); card.appendChild(bar);
    const lim=el('div','bc-limit'), ll=el('span',null,t(W.lose?'wAimLose':'wAimGain')); lim.appendChild(ll);
    const pc=el('span','bc-pct', t('wPct',{n:W.pct})); pc.id='wPct'; lim.appendChild(pc);
    card.appendChild(lim);
  } else if (owner===uid && !ro){
    const b=el('button','bc-set',t('wSetGoal')); b.type='button'; b.id='setGoalBtn'; b.onclick=()=>{ openListSheet(curList()); setTimeout(()=>{ const i=$('lGoal'); if(i) i.focus(); },160); };
    card.appendChild(b);
  }
  // a short encouraging line
  if (W.count){
    const k = W.reached ? 'wCheerReached' : W.pct!==null && W.pct>=75 ? 'wCheerAlmost' : W.moved>0 ? (W.lose ? 'wCheerLost' : 'wCheerGained') : 'wCheerStart';
    const c=el('p','bc-pace ok w-cheer', t(k,{n:wfmt(Math.abs(W.moved||0))})); c.id='wCheer'; card.appendChild(c);
  }
  return card;
}
// the weigh-ins as a line over time, with the goal as a dashed line (left to right in both languages)
function weightChart(W, l){
  const sec=el('section','w-chart'); sec.id='weightChart';
  sec.appendChild(el('h4','w-h',t('wChart')));
  if (W.count<2){ sec.appendChild(el('p','sub w-soon',t('wChartSoon'))); return sec; }
  const NS='http://www.w3.org/2000/svg', Wd=340, H=170, P={l:34, r:12, t:12, b:24};
  const pts=W.weighIns.map(w=>{ const [y,m,d]=String(w.day||dayKey(w.createdAt||Date.now())).split('-').map(Number); return {x:new Date(y,m-1,d).getTime(), y:+w.weight}; });
  const vals=pts.map(p=>p.y).concat(W.goal!==null?[W.goal]:[]).concat(W.start!==null?[W.start]:[]);
  let lo=Math.min(...vals), hi=Math.max(...vals); const pad=Math.max(0.5,(hi-lo)*0.12); lo-=pad; hi+=pad;
  const x0=pts[0].x, x1=pts[pts.length-1].x, span=Math.max(1, x1-x0);
  const X=x=> P.l + (pts.length===1 ? 0.5 : (x-x0)/span) * (Wd-P.l-P.r), Y=v=> P.t + (hi-v)/(hi-lo) * (H-P.t-P.b);
  const svg=document.createElementNS(NS,'svg'); svg.setAttribute('viewBox',`0 0 ${Wd} ${H}`); svg.setAttribute('class','w-svg'); svg.setAttribute('role','img'); svg.setAttribute('dir','ltr');
  svg.setAttribute('aria-label', t('wChart')+': '+W.weighIns.map(w=>fmtDay(w.day)+' '+wfmt(w.weight)).join(', '));
  const mk=(tag, attrs, txt)=>{ const n=document.createElementNS(NS,tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (txt!==undefined) n.textContent=txt; svg.appendChild(n); return n; };
  // three faint guide lines with their weights
  for (let i=0;i<3;i++){ const v=lo+(hi-lo)*(i+0.5)/3, y=Y(v).toFixed(1); mk('line',{x1:P.l, x2:Wd-P.r, y1:y, y2:y, class:'w-grid'}); mk('text',{x:P.l-6, y:+y+3, class:'w-ax', 'text-anchor':'end'}, fmtWeight(v, numLocale)); }
  const line=pts.map(p=>X(p.x).toFixed(1)+','+Y(p.y).toFixed(1)).join(' ');
  const defs=mk('defs',{}); const g=document.createElementNS(NS,'linearGradient'); g.id='wFill'; g.setAttribute('x1','0'); g.setAttribute('y1','0'); g.setAttribute('x2','0'); g.setAttribute('y2','1');
  for (const [o,a] of [['0','0.28'],['1','0']]){ const st=document.createElementNS(NS,'stop'); st.setAttribute('offset',o); st.setAttribute('stop-color','var(--green)'); st.setAttribute('stop-opacity',a); g.appendChild(st); }
  defs.appendChild(g);
  mk('polygon',{points:`${X(pts[0].x).toFixed(1)},${H-P.b} ${line} ${X(pts[pts.length-1].x).toFixed(1)},${H-P.b}`, fill:'url(#wFill)'});
  if (W.goal!==null){ const gy=Y(W.goal).toFixed(1); mk('line',{x1:P.l, x2:Wd-P.r, y1:gy, y2:gy, class:'w-goal'}); mk('text',{x:Wd-P.r, y:+gy-5, class:'w-goal-t', 'text-anchor':'end'}, t('wGoalLine',{w:wfmt(W.goal)})); }
  mk('polyline',{points:line, class:'w-line'});
  pts.forEach((p,i)=>mk('circle',{cx:X(p.x).toFixed(1), cy:Y(p.y).toFixed(1), r: i===pts.length-1 ? 4.5 : 3, class:'w-dot'+(i===pts.length-1?' last':'')}));
  // first and last day under the chart
  mk('text',{x:P.l, y:H-6, class:'w-ax', 'text-anchor':'start'}, fmtDay(W.weighIns[0].day));
  mk('text',{x:Wd-P.r, y:H-6, class:'w-ax', 'text-anchor':'end'}, fmtDay(W.weighIns[W.count-1].day));
  sec.appendChild(svg);
  return sec;
}
function weighInRow(w, prev, W, ro, many){
  const row=el('div','item entry weigh-in'+(ro?' ro':''));
  const body=el('div','body');
  const nm=el('div','name'); nm.append(el('span','e-cat','📅'), ' '+fmtDay(w.day)); body.appendChild(nm);
  if (w.name) body.appendChild(el('div','desc',w.name));
  const meta=el('div','meta');
  if (prev===null || prev===undefined) meta.appendChild(el('span','w-first',t('wFirst')));
  else { const d=Math.round((w.weight-prev)*10)/10, good=weightGood(d, W.lose); meta.appendChild(el('span','w-change'+(good===true?' good':good===false?' away':''), d ? wChange(d) : '=')); }
  if (many && w.addedBy && names[w.addedBy]){ const a=el('span','who',initials(w.addedBy)); a.title=t('addedBy',{name:names[w.addedBy]}); meta.appendChild(a); }
  body.appendChild(meta);
  if (!ro){ body.onclick=()=>openEdit(w.id); body.tabIndex=0; body.setAttribute('role','button'); body.onkeydown=e=>{ if(e.key==='Enter') openEdit(w.id); }; }
  const amt=el('div','amt', wfmt(w.weight)); amt.dir=wDir;
  row.append(body, amt);
  return row;
}
// ---- collect money: lists of type "collect" hold one entry per person giving money ----
// Each entry: the person's name (one of the list's people, with uid, or anyone typed by name), the amount, how they
// paid (cash, a bank transfer with the bank's name, or another way) and whether it came (paid:false = still to come).
// The list can have a goal (the total to collect) and an amount asked of each person (filled in for each new person).
// Adding and changing go through the "Add person" form (collect.add / collect.update); deleting uses items.remove.
const isCollect = () => hasList() && curType()==='collect';
const COLLECT_IC = { cash:'💵', bank:'🏦', other:'💳' };
// "🏦 Al Rajhi", "💵 Cash"
// a row: "🏦 Al Rajhi → Albilad" (their bank to mine); the card's totals: "🏦 Albilad" (the bank it came into)
const bankText = e => { const f=bankName(e.bank, isAr?'ar':'en'), to=bankName(e.toBank, isAr?'ar':'en'); const ar=isAr ? ' ← ' : ' → '; return f && to ? f+ar+to : f || (to ? ar.trim()+' '+to : t('cBank')); };
const howText = e => { const m=collectMethod(e); return COLLECT_IC[m]+' '+(m==='bank' ? bankText(e) : t(m==='cash' ? 'cCash' : 'cOther')); };
const wayText = w => COLLECT_IC[w.method]+' '+(w.method==='bank' ? (bankName(w.bank, isAr?'ar':'en') || t('cBank')) : t(w.method==='cash' ? 'cCash' : 'cOther'));
const colInitials = name => String(name||'').trim().split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase() || '•';
function renderCollect(){
  const ro=!canEdit(), l=curList()||{}, every=[...items.values()];
  const C=collectSummary(every, l.goal), waiting=!itemsSeen && !every.length;
  if (mode!=='plan') mode='plan';
  $('summary').textContent = waiting ? t('loading') : !every.length ? t('homeEmptyCollect')
    : C.goal!==null ? t('cSummaryGoal',{amount:money(C.collected), goal:money(C.goal)}) : t('cSummary',{amount:money(C.collected), n:peopleCount(C.paidCount)});
  $('bar').parentElement.classList.add('hidden'); // v143: the collection card has its own bar
  $('mPlan').classList.add('on'); $('mHist').classList.remove('on');
  $('catPick').classList.add('hidden'); $('catPick').dataset.type='';
  // people are added through "+ Add person" (a form), not the add bar
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom = ro ? 'calc(env(safe-area-inset-bottom) + 24px)' : 'calc(env(safe-area-inset-bottom) + 96px)';
  const main=$('main'); main.innerHTML=''; main.className='budget collect';
  if (ro) roNote(main);
  if (waiting){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  if (every.length) main.appendChild(collectCard(C, l));
  const shown = itemQuery ? every.filter(e=>matches(e.name+' '+(e.note||'')+' '+(e.bank||''), itemQuery)) : every;
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
  }
  if (!every.length){
    const e=el('div','empty'); e.innerHTML='<b>💵</b>'; e.appendChild(document.createTextNode(t(ro?'cEmptyRo':'cEmpty'))); main.appendChild(e);
  } else if (itemQuery && !shown.length){
    const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e);
  }
  const sorted=sortCollect(shown), wait=sorted.filter(e=>!collectPaid(e)), paid=sorted.filter(collectPaid);
  for (const [key, list, id, sum] of [['cWaiting', wait, 'collectWaiting', C.pending], ['cPaidList', paid, 'collectPaid', C.collected]]){
    if (!list.length) continue;
    const g=el('section','bx-card split-exps col-list'+(key==='cWaiting'?' waiting':'')); g.id=id;
    const gh=el('div','se-head'); gh.append(el('b',null,t(key)+' · '+list.length)); const tot=el('span',null,money(itemQuery ? list.reduce((s,e)=>s+(+e.amount||0),0) : sum)); tot.dir='ltr'; gh.appendChild(tot); g.appendChild(gh);
    for (const e of list) g.appendChild(collectRow(e, ro));
    main.appendChild(g);
  }
  if (!ro){ const f=el('button','split-fab','+ '+t('cAddPerson')); f.type='button'; f.id='addPayerBtn'; f.onclick=()=>openCollect(null); main.appendChild(f); }
}
// the totals: collected (of the goal, with a bar), what is still to come, and what came in by cash or by each bank
function collectCard(C, l){
  const card=el('section','budget-card collect-card'+(C.goal!==null?' lvl-ok':'')+(C.reached?' reached':'')); card.id='collectCard';
  const top=el('div','cc-top');
  const big=el('div','cc-big'); big.append(el('span','cc-lbl',t('cCollected'))); const v=el('b','cc-amt',money(C.collected)); v.dir='ltr'; big.appendChild(v);
  top.appendChild(big);
  if (C.goal!==null){
    const pct=el('span','bc-pct cc-pct',C.pct+'%'); pct.id='collectPct'; top.appendChild(pct);
  }
  card.appendChild(top);
  if (C.goal!==null){
    const bar=el('div','bc-bar'); const i=el('i'); i.style.width=C.pct+'%'; bar.appendChild(i); card.appendChild(bar);
    card.appendChild(el('div','cc-goal', C.reached ? t('cGoalReached',{goal:money(C.goal)}) : t('cOfGoal',{goal:money(C.goal), left:money(C.left)})));
  }
  // paid / still to come, side by side
  const st=el('div','cc-stats');
  const stat=(id, label, value, sub, cls)=>{ const s_=el('div','cc-stat'+(cls?' '+cls:'')); s_.id=id; s_.append(el('span',null,label)); const b=el('b',null,value); b.dir='ltr'; s_.appendChild(b); s_.appendChild(el('small',null,sub)); st.appendChild(s_); };
  stat('ccPaid', t('cPaidStat'), money(C.collected), peopleCount(C.paidCount));
  stat('ccWaiting', t('cWaitingStat'), money(C.pending), peopleCount(C.waitCount), C.waitCount ? 'wait' : '');
  card.appendChild(st);
  // where it was received: cash, each of my banks, other ways
  if (C.byMethod.length){
    const w=el('div','cc-ways'); w.id='collectWays';
    w.appendChild(el('div','cc-ways-h',t('cByHow')));
    for (const m of C.byMethod){
      const r=el('div','cc-way'); r.dataset.method=m.method;
      r.append(el('span','cc-way-nm',wayText(m)), el('span','cc-way-n',peopleCount(m.count)));
      const a=el('b',null,money(m.amount)); a.dir='ltr'; r.appendChild(a);
      w.appendChild(r);
    }
    card.appendChild(w);
  }
  return card;
}
// one person: "Amr · 🏦 Al Rajhi · 18 Dec", the amount, and for someone still to pay a "Paid" button
function collectRow(e, ro){
  const paid=collectPaid(e), row=el('div','sx-row col-row'+(paid?'':' waiting')); row.dataset.id=e.id;
  const av=el('span','sw-av',colInitials(e.name)); av.style.background=avatarColor(e.name);
  const body=el('div','sx-body');
  const nm=el('b',null,e.name); if (e.uid===uid) nm.textContent=e.name+' ('+t('sYou')+')';
  body.appendChild(nm);
  // paid: how and when; still to pay: just that (how they'll pay shows when the row is opened)
  const parts = paid ? [howText(e), ...(e.paidAt||e.createdAt ? [fmtShortDate(e.paidAt||e.createdAt)] : [])] : ['⏳ '+t('cNotYet')];
  body.appendChild(el('span','sx-desc col-how-line',parts.join(' · ')));
  if (e.note) body.appendChild(el('span','sx-desc sx-note',e.note));
  const amt=el('b','sx-amt',money(+e.amount||0)); amt.dir='ltr';
  row.append(av, body, amt);
  if (!paid && !ro){
    const b=el('button','sw-settle col-mark','✓ '+t('cMarkPaid')); b.type='button';
    b.onclick=ev=>{ ev.stopPropagation(); markCollectPaid(e); };
    row.appendChild(b);
  }
  if (!ro){ row.tabIndex=0; row.setAttribute('role','button'); row.onclick=()=>openEdit(e.id); row.onkeydown=k=>{ if(k.key==='Enter' && k.target===row) openEdit(e.id); }; }
  return row;
}
function markCollectPaid(e){
  if (!canEdit()) return viewOnly();
  const now=Date.now();
  items.set(e.id, {...e, paid:true, paidAt:now}); render();
  setStatus(t('cMarkedPaid',{name:e.name, amount:money(+e.amount||0)}));
  if (!localOnly()) change('collect.update', {...here(), id:e.id, paid:true}, [{path:P('items/'+e.id), op:'update', data:{paid:true, paidAt:now}}]);
}
// ---- the "Add person" form: who (one of the people sharing it, or any name), how much, how they paid, paid yet ----
let colDraft=null;   // {id (when changing one), uid (one of the list's people) , method, paid}
function openCollect(it){
  if (!canEdit()) return viewOnly();
  const l=curList()||{};
  colDraft={id:it?it.id:null, uid:it&&it.uid?it.uid:null, method:it?collectMethod(it):'cash', paid:it?collectPaid(it):true};
  $('colTitle').textContent=t(it?'cEditPerson':'cAddPerson'); $('colSave').textContent=t(it?'save':'cAddPerson');
  $('colName').value=it?it.name:''; $('colAmount').value=it?amountIn(it.amount):(l.each?amountIn(l.each):'');
  // my banks: the one used most here is filled in for a new transfer
  const mine=collectBanks([...items.values()], 'toBank');
  setBankPick('colBank', it&&it.bank?it.bank:''); setBankPick('colToBank', it ? (it.toBank||'') : (mine[0]||'')); $('colNote').value=it&&it.note?it.note:'';
  $('colCur').textContent=(l.currency||'').trim();
  $('colDel').classList.toggle('hidden', !it);
  renderCollectForm(); $('colSheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (colDraft) renderCollectForm(); });
  if (!it) focusFirst('colName', 50);
}
function renderCollectForm(){
  if (!colDraft) return;
  const people=peopleNow(), order=[...people.filter(p=>p.uid===uid), ...people.filter(p=>p.uid!==uid)];
  // the people sharing this: tap one instead of typing the name
  const box=$('colPeople'); box.innerHTML=''; box.classList.toggle('hidden', !order.length);
  for (const x of order){
    const on=colDraft.uid===x.uid, b=el('button','chip'+(on?' on':''), x.uid===uid ? t('sYou') : x.name||'•'); b.type='button'; b.dataset.uid=x.uid; b.setAttribute('aria-pressed',String(on));
    b.onclick=()=>{ if (colDraft.uid===x.uid){ colDraft.uid=null; } else { colDraft.uid=x.uid; $('colName').value=x.name||''; } renderCollectForm(); };
    box.appendChild(b);
  }
  $('colPeopleHint').classList.toggle('hidden', !order.length);
  const how=$('colHow'); how.innerHTML='';
  for (const m of ['cash','bank','other']){
    const on=colDraft.method===m, b=el('button','chip'+(on?' on':''), COLLECT_IC[m]+' '+t(m==='cash'?'cCash':m==='bank'?'cBankTransfer':'cOther')); b.type='button'; b.dataset.method=m; b.setAttribute('role','radio'); b.setAttribute('aria-checked',String(on));
    b.onclick=()=>{ colDraft.method=m; renderCollectForm(); if (m==='bank' && !bankPick('colBank')) $('colBankSel').focus(); };
    how.appendChild(b);
  }
  $('colBankBox').classList.toggle('hidden', colDraft.method!=='bank');

  const pd=$('colPaid'); pd.innerHTML='';
  for (const v of [true,false]){
    const on=colDraft.paid===v, b=el('button','chip'+(on?' on':''), v ? '✓ '+t('cPaidYes') : '⏳ '+t('cNotYet')); b.type='button'; b.dataset.paid=String(v); b.setAttribute('role','radio'); b.setAttribute('aria-checked',String(on));
    b.onclick=()=>{ colDraft.paid=v; renderCollectForm(); };
    pd.appendChild(b);
  }
}
// typing a different name than the picked person's means someone else
// the bank drop-downs: the banks in Saudi Arabia in the reader's language, then "Other…" to type a name
function fillBankSel(sel){
  const lang=isAr?'ar':'en';
  if (sel.dataset.lang===lang) return; sel.dataset.lang=lang; sel.innerHTML='';
  const add=(v, label)=>{ const o=document.createElement('option'); o.value=v; o.textContent=label; sel.appendChild(o); };
  add('', t('cPickBank'));
  for (const b of SA_BANKS) add(b.en, lang==='ar' ? b.ar : b.en);
  add('*', t('cOtherBank'));
}
function setBankPick(id, name){
  const sel=$(id+'Sel'), inp=$(id); fillBankSel(sel);
  const known=findBank(name), typed=String(name||'').trim();
  sel.value = known ? known.en : typed ? '*' : '';
  inp.value = known ? '' : typed; inp.classList.toggle('hidden', sel.value!=='*');
}
// what is picked: a bank on the list by its English name, or what was typed under "Other…"
const bankPick = id => { const v=$(id+'Sel').value; return v==='*' ? $(id).value.trim().slice(0,60) : v; };
for (const id of ['colBank','colToBank']) $(id+'Sel').addEventListener('change', ()=>{ const other=$(id+'Sel').value==='*'; $(id).classList.toggle('hidden', !other); if (other) $(id).focus(); });
$('colName').addEventListener('input', ()=>{
  if (!colDraft || !colDraft.uid) return;
  const p=peopleNow().find(x=>x.uid===colDraft.uid);
  if (!p || nameKey(p.name)!==nameKey($('colName').value)){ colDraft.uid=null; renderCollectForm(); }
});
function closeCollect(){ colDraft=null; $('colSheet').classList.add('hidden'); }
function saveCollect(){
  if (!colDraft) return closeCollect();
  const name=$('colName').value.trim().slice(0,80), amount=parseAmount($('colAmount').value);
  if (!name){ $('colName').focus(); return setStatus(t('cNeedName'), true); }
  if (amount===null || !(amount>0)){ $('colAmount').focus(); return setStatus(t('badAmount'), true); }
  const d=colDraft, bank=d.method==='bank' ? bankPick('colBank') : '', note=$('colNote').value.trim().slice(0,120);
  const toBank=d.method==='bank' ? bankPick('colToBank') : '';
  if (d.method==='bank' && !bank){ ($('colBankSel').value==='*' ? $('colBank') : $('colBankSel')).focus(); return setStatus(t('cNeedBank'), true); }
  if (d.method==='bank' && !toBank){ ($('colToBankSel').value==='*' ? $('colToBank') : $('colToBankSel')).focus(); return setStatus(t('cNeedToBank'), true); }
  closeCollect();
  const now=Date.now();
  if (!d.id){
    if (!hasList()) return;
    const data={name, amount, method:d.method, paid:d.paid, note, qty:1, cat:'other', done:false, addedBy:me||null, doneBy:null, createdAt:now};
    if (bank){ data.bank=bank; data.toBank=toBank; }
    if (d.paid) data.paidAt=now;
    if (d.uid) data.uid=d.uid;
    const args={name, amount, method:d.method, paid:d.paid, note, ...(bank ? {bank, toBank} : {}), ...(d.uid ? {uid:d.uid} : {})};
    setStatus(t(d.paid ? 'cAdded' : 'cAddedWaiting',{name, amount:money(amount)}));
    if (localOnly()){ const id='l'+now; items.set(id,{id,...data}); render(); return; }
    const ref=db.collection('items').doc();
    items.set(ref.id,{id:ref.id,...data}); render();
    return change('collect.add', {...here(), ...args, id:ref.id}, [{path:P('items/'+ref.id), op:'set', data}]);
  }
  const it=items.get(d.id); if (!it) return;
  const args={...here(), id:d.id}, data={}, nx={...it};
  const set=(k, v, store)=>{ args[k]=v; data[k]=store===undefined ? v : store; nx[k]=v; };
  if (name!==it.name) set('name', name);
  if (amount!==it.amount) set('amount', amount);
  if (note!==(it.note||'')) set('note', note);
  if (d.method!==collectMethod(it) || bank!==(it.bank||'') || toBank!==(it.toBank||'')){ args.method=d.method; args.bank=bank; args.toBank=toBank; data.method=d.method; data.bank=bank||removeField(); data.toBank=toBank||removeField(); nx.method=d.method; nx.bank=bank; nx.toBank=toBank; }
  if (d.paid!==collectPaid(it)){ args.paid=d.paid; data.paid=d.paid; nx.paid=d.paid; data.paidAt=d.paid ? now : removeField(); nx.paidAt=d.paid ? now : 0; }
  if ((d.uid||null)!==(it.uid||null)){ args.uid=d.uid||null; data.uid=d.uid||removeField(); if (d.uid) nx.uid=d.uid; else delete nx.uid; }
  if (Object.keys(data).length===0) return;
  items.set(d.id, nx); render();
  if (!localOnly()) change('collect.update', args, [{path:P('items/'+d.id), op:'update', data}]);
}
$('colCancel').onclick=closeCollect;
$('colSave').onclick=saveCollect;
$('colSheet').onclick=e=>{ if(e.target.id==='colSheet') closeCollect(); };
$('colDel').onclick=()=>{ const id=colDraft&&colDraft.id; closeCollect(); if (id) removeItem(id); };
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && colDraft) closeCollect(); });
// ---- contacts: lists of type "contacts" hold one entry per person (v171) ----
// Each entry: the name, and optionally a job title, company, two numbers, email, website, address and note (CONTACT_FIELDS
// in list-logic.js), and a photo of the front (photo) and back (photoBack) of their business card. The list is an address
// book; a tap opens the contact's own page (contactId), where everyone can call, write or save it, and editors change it.
const isContacts = () => hasList() && curType()==='contacts';
let contactId=null, contactScroll=0, contactFromHome=false;
const contactOpen = () => isContacts() && contactId ? items.get(contactId) || null : null;
function parseContact(v){
  const c={}; for (const k in CONTACT_FIELDS) if (k!=='note' && v[k]) c[k]=String(v[k]);
  const back=parsePhoto(v.photoBack); if (back) c.photoBack=back;
  if (Array.isArray(v.labels)) c.labels=cleanLabels(v.labels);
  return c;
}
const contactLine = c => [c.job, c.company].filter(Boolean).join(' · ');
// a card photo just picked shows at once, while it is still being sent: contact id -> { front, back }
const cardsOnTheWay = new Map();
const CARD_SIDES = { front:'photo', back:'photoBack' };
const cardOf = (c, side) => (cardsOnTheWay.get(c.id)||{})[side] || c[CARD_SIDES[side]] || null;
const CT_SVG = {
  call:'<path d="M5 4h4l2 5-2.5 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  wa:'<path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/><path d="M9 9.500c.5 2.5 2.5 4.5 5 5"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/>',
  map:'<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'
};
// links people tap: tel: and mailto: open the phone's own apps, the others a new tab
function contactLink(kind, cls, href, label){
  const a=el('a', cls); a.href=href; a.dataset.act=kind; if (label) a.setAttribute('aria-label', label);
  if (/^https?:/.test(href)){ a.target='_blank'; a.rel='noopener noreferrer'; }
  if (CT_SVG[kind]) a.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+CT_SVG[kind]+'</svg>';
  return a;
}
const telLink = n => dialNumber(n) ? 'tel:'+dialNumber(n) : '';
const mailLink = e => isEmail(String(e||'').trim().toLowerCase()) ? 'mailto:'+encodeURIComponent(e.trim()).replace(/%40/g,'@') : '';
const mapLink = a => a ? 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a) : '';
function contactAvatar(c, cls){ const av=el('span',cls,colInitials(c.name)); av.style.background=avatarColor(c.name); av.setAttribute('aria-hidden','true'); return av; }
function renderContacts(){
  const ro=!canEdit(), every=[...items.values()], waiting=!itemsSeen && !every.length;
  if (mode!=='plan') mode='plan';
  $('summary').textContent = waiting ? t('loading') : every.length ? contactsCount(every.length) : t('homeEmptyContacts');
  $('bar').parentElement.classList.add('hidden');
  $('mPlan').classList.add('on'); $('mHist').classList.remove('on');
  $('catPick').classList.add('hidden'); $('catPick').dataset.type='';
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom = ro ? 'calc(env(safe-area-inset-bottom) + 24px)' : 'calc(env(safe-area-inset-bottom) + 96px)';
  const main=$('main'); main.innerHTML=''; main.className='budget contacts';
  if (ro) roNote(main);
  if (waiting){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  const shown = sortContacts(itemQuery ? every.filter(c=>contactMatches(c, itemQuery)) : every, lang);
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
  }
  if (!shown.length){
    const e=el('div','empty'); e.innerHTML='<b>'+(every.length ? '🔍' : '📇')+'</b>'; e.appendChild(document.createTextNode(t(every.length ? 'noMatches' : ro ? 'ctEmptyRo' : 'ctEmpty'))); main.appendChild(e);
  } else {
    const g=el('section','ct-list'); g.id='contactList';
    for (const c of shown) g.appendChild(contactRow(c));
    main.appendChild(g);
  }
  if (!ro){ const f=el('button','split-fab','+ '+t('ctAdd')); f.type='button'; f.id='addContactBtn'; f.onclick=()=>openContactForm(null); main.appendChild(f); }
}
// v181: in My pocket contacts are the people themselves, from all my contacts lists together. The lists behind them show
// (under the people) only when they are shared with someone.
const contactGroups = () => contactBooks().filter(l=>homeSharedWith(l).length);
const peopleOnly = l => !!l && contactBooks().some(b=>b.id===l.id) && !contactGroups().some(b=>b.id===l.id);
// everyone in my contacts lists, each with the list they are in (book)
function homePeople(){
  const all=[];
  for (const l of contactBooks()){
    const byId=new Map((homeDocs(l)||[]).map(v=>[v.id, v]));
    // one just added shows before the list has been read
    if (l.id===listId && !itemsSeen) for (const [id,v] of items) byId.set(id, v);
    for (const [id,v] of byId) all.push({...parseContact(v), id, name:String(v.name||''), note:String(v.note||''), createdAt:+v.createdAt||0, photo:parsePhoto(v.photo), book:l.id, labels:labelsIn(parseContact(v), l)});
  }
  return all;
}
function sortPeople(list){
  const by=kindSort('contacts'), az=sortContacts(list, lang);
  return by==='nameZ' ? az.reverse() : by==='newest' ? az.sort((a,b)=>b.createdAt-a.createdAt) : by==='oldest' ? az.sort((a,b)=>a.createdAt-b.createdAt) : az;
}
function showPeople(q=''){ homeFilter='contacts'; homeQuery=q; homePage=0; goHome(); }
function openPerson(c){
  const at=window.scrollY, filter=homeFilter, q=homeQuery, page=homePage;
  if (listId!==c.book) openList(uid, c.book);
  homeView=false; homeFilter=filter; homeQuery=q; homePage=page;   // ‹ comes back to the same page
  if (!items.has(c.id)) items.set(c.id, c);
  renderLists(); openContact(c.id); contactScroll=at; contactFromHome=true;
}
// ---- labels (v181): any number on a person, picked in the form; the chips above the people show one label's people ----
let contactLabel='';   // the label chosen above the people, '' = everyone
const labelsIn = (c, l) => labelsOf(c, l, tEach('grpContacts'));
const LABEL_HUES=[38,330,215,155,275,12,190,95];
function labelPill(name){ let h=0; for (const ch of nameKey(name)) h=(h*31+ch.charCodeAt(0))>>>0; const p=el('span','ct-label',name); p.dir='auto'; p.style.setProperty('--h', LABEL_HUES[h%LABEL_HUES.length]); return p; }
function labelPills(labels){ const w=el('span','ct-labels'); for (const x of labels) w.appendChild(labelPill(x)); return w; }
function labelChips(labels){
  const box=el('div','chips ct-filter'); box.id='contactLabels'; box.setAttribute('role','group'); box.setAttribute('aria-label',t('ctLabels'));
  for (const x of ['', ...labels]){
    const on=nameKey(x)===nameKey(contactLabel), b=el('button','chip'+(on?' on':''), x || t('ctEveryone')); b.type='button'; b.dir='auto'; b.dataset.label=x; b.setAttribute('aria-pressed',on?'true':'false');
    b.onclick=()=>{ const at=box.scrollLeft; contactLabel=x; homePage=0; renderHome(); const n=$('contactLabels'); if (n){ n.scrollLeft=at; const c=n.querySelector('.on'); if (c) c.focus({preventScroll:true}); } };
    box.appendChild(b);
  }
  return box;
}
const PEOPLE_FIRST=5;   // how many show among everything else, before "See all"
// the people as rows of the address book, and the groups under them. all: the Contacts page itself, not a part of "All"
function homePeopleSection(main, people, groups, all, n){
  if (!all){
    const lab=el('div','home-label k-contacts'); lab.append(el('span',null,t('grpContacts')), el('span','n',String(n)));
    if (n>PEOPLE_FIRST || contactGroups().length){ const see=el('button','home-see',t('homeSeeAll')); see.type='button'; see.dataset.filter='contacts'; see.onclick=()=>{ homeFilter='contacts'; homePage=0; renderHome(); window.scrollTo(0,0); }; lab.appendChild(see); }
    main.appendChild(lab);
  }
  if (all){
    const labels=allLabels(homePeople(), lang);
    if (contactLabel && !labels.some(x=>nameKey(x)===nameKey(contactLabel))) contactLabel='';   // its last person lost it
    if (labels.length) main.appendChild(labelChips(labels));
    if (contactLabel) people=people.filter(c=>hasLabel(c, contactLabel));
  }
  if (people.length){
    const g=el('section','ct-list'); g.id='contactList';
    for (const c of all ? people : people.slice(0,PEOPLE_FIRST)) g.appendChild(contactRow(c, ()=>openPerson(c)));
    main.appendChild(g);
  } else if (all && homeQuery && (contactLabel || !groups.length)) main.appendChild(el('div','empty',t('noMatches')));
  else if (all && !homeQuery){
    if (contactBooks().some(l=>!homeDocs(l))) main.appendChild(loadingBlock(t('loadingList')));
    else {
      const e=el('div','empty'); e.innerHTML='<b>📇</b>'; e.appendChild(document.createTextNode(t('ctEmpty')));
      const b=el('button','btn btn-primary nl-create',t('ctAdd')); b.type='button'; b.id='addContactBtn'; b.onclick=newContact; e.appendChild(b); main.appendChild(e);
    }
  }
  if (groups.length){
    if (all){ const lab=el('div','home-label k-contacts'); lab.id='contactGroups'; lab.append(el('span',null,t('ctSharedBy')), el('span','n',String(groups.length))); main.appendChild(lab); }
    const card=el('div','home-card'); for (const l of groups) card.appendChild(homeEntry(l, true, null, 'rows')); main.appendChild(card);
  }
}
// a row: who, what they do, a small picture of the card, and a call button
function contactRow(c, go){
  const row=el('div','ct-row'); row.dataset.id=c.id;
  const open=el('button','ct-open'); open.type='button';
  const tx=el('span','ct-tx'); tx.appendChild(el('b',null,c.name)); const line=contactLine(c) || c.phone || c.email; if (line){ const s=el('small',null,line); s.dir='auto'; tx.appendChild(s); }
  // on a shared list's own page, that list's name says nothing new
  const l=curList()||{}, labels=go ? c.labels : labelsIn(c, l).filter(x=>nameKey(x)!==nameKey(l.name));
  if (labels.length) tx.appendChild(labelPills(labels));
  open.append(contactAvatar(c,'ct-av'), tx);
  const card=cardOf(c,'front') || cardOf(c,'back');
  if (card){ const im=document.createElement('img'); im.className='ct-thumb'; im.src=thumbSrc(card.thumb); im.alt=t('ctCard'); open.appendChild(im); }
  open.onclick=go || (()=>openContact(c.id)); row.appendChild(open);
  const tel=telLink(c.phone || c.phone2);
  if (tel) row.appendChild(contactLink('call','ct-call',tel,t('ctCallName',{name:c.name})));
  return row;
}
function openContact(id){ contactScroll=window.scrollY; contactFromHome=false; contactId=id; render(); window.scrollTo(0,0); const b=$('contactBack'); if (b) b.focus({preventScroll:true}); }
function closeContact(){
  contactId=null;
  if (contactFromHome) goHome(); else render();
  window.scrollTo(0,contactScroll);
}
// the contact's own page
function renderContact(c){
  const ro=!canEdit(), main=$('main'); main.innerHTML=''; main.className='budget contacts';
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom='calc(env(safe-area-inset-bottom) + 24px)';
  const top=el('div','ct-top'), from=contactFromHome || peopleOnly(curList()) ? t('grpContacts') : (curList()||{}).name||'';
  const back=el('button','ct-back'); back.type='button'; back.id='contactBack'; back.append(el('span','ct-chev','‹'), el('span','ct-back-t',from)); back.setAttribute('aria-label',t('ctBack',{list:from})); back.onclick=closeContact; top.appendChild(back);
  if (!ro){ const e=el('button','ct-edit',t('ctEditBtn')); e.type='button'; e.id='contactEdit'; e.onclick=()=>openContactForm(c); top.appendChild(e); }
  main.appendChild(top);
  const hd=el('div','ct-head'); hd.appendChild(contactAvatar(c,'ct-av big')); hd.appendChild(el('h2',null,c.name)); if (contactLine(c)) hd.appendChild(el('p',null,contactLine(c)));
  const labels=labelsIn(c, curList()); if (labels.length) hd.appendChild(labelPills(labels));
  main.appendChild(hd);
  const wa=[c.phone, c.phone2].map(whatsappNumber).find(Boolean);
  const acts=[['call','ctCall',telLink(c.phone || c.phone2)], ['wa','ctWhatsApp',wa ? 'https://wa.me/'+wa : ''], ['mail','ctMail',mailLink(c.email)], ['map','ctMap',mapLink(c.address)]].filter(x=>x[2]);
  if (acts.length){ const box=el('div','ct-acts'); box.id='contactActs'; for (const [k,label,href] of acts){ const a=contactLink(k,'ct-act',href); a.appendChild(el('span',null,t(label))); box.appendChild(a); } main.appendChild(box); }
  // the business card: a tap shows it full screen
  const sides=Object.keys(CARD_SIDES).filter(s=>cardOf(c,s));
  if (sides.length){
    const g=el('section','ct-card'); g.id='contactCard'; g.appendChild(el('h4',null,t('ctCard')));
    const two=el('div','ct-sides'+(sides.length===1 ? ' one' : ''));
    for (const s of sides){
      const p=cardOf(c,s), f=el('div','ct-side'), b=el('button','ct-pic'); b.type='button'; b.dataset.side=s; b.setAttribute('aria-label',t(s==='front' ? 'ctFrontOf' : 'ctBackOf',{name:c.name}));
      const im=document.createElement('img'); im.alt=''; im.src=p.data ? thumbSrc(p.data) : thumbSrc(p.thumb); b.appendChild(im);
      if (!p.data){ photoSrc(photoPath(p.id)).then(src=>{ im.src=src; }).catch(()=>{}); b.onclick=()=>showPhoto({path:photoPath(p.id), thumb:p.thumb, alt:t(s==='front' ? 'ctFrontOf' : 'ctBackOf',{name:c.name}), closeLabel:t('close')}); }
      f.append(b, el('small',null,p.data ? t('photoAdding') : t(s==='front' ? 'ctFront' : 'ctBackSide'))); two.appendChild(f);
    }
    g.appendChild(two); main.appendChild(g);
  }
  const rows=[['ctPhone',c.phone,telLink(c.phone),'ltr'], ['ctPhone2',c.phone2,telLink(c.phone2),'ltr'], ['ctEmail',c.email,mailLink(c.email),'ltr'], ['ctWeb',c.web,webLink(c.web),'ltr'], ['ctAddress',c.address,mapLink(c.address),'auto'], ['ctNote',c.note,'','auto']].filter(r=>r[1]);
  if (rows.length){
    const dl=el('dl','ct-info'); dl.id='contactInfo';
    for (const [k,v,href,dir] of rows){ const r=el('div','ct-field'), dd=el('dd'); r.appendChild(el('dt',null,t(k))); const x=href ? contactLink(k,'',href) : el('span'); x.textContent=v; x.dir=dir; dd.appendChild(x); r.appendChild(dd); dl.appendChild(r); }
    main.appendChild(dl);
  }
  const sv=el('button','btn btn-primary ct-save',t('ctSave')); sv.type='button'; sv.id='contactSave'; sv.onclick=()=>saveToPhone(c); main.appendChild(sv);
}
// "Save to phone contacts": a vCard. Phones that can hand a file to another app offer Contacts there; others download it.
async function saveToPhone(c){
  const name=(String(c.name).replace(/[\\/:*?"<>|\x00-\x1f]+/g,' ').trim().slice(0,60)||'contact')+'.vcf', file=new File([vCard(c)], name, {type:'text/vcard'});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file]}); return; }catch(e){ if (e && e.name==='AbortError') return; }
  }
  const a=document.createElement('a'), url=URL.createObjectURL(file); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 60000);
  setStatus(t('ctSaved'));
}
// ---- the "Add contact" form ----
// front / back: the photo kept so far ({id, thumb}), a new one ({data, thumb}) or null
let conDraft=null;
const CON_INPUTS={name:'conName', job:'conJob', company:'conCompany', phone:'conPhone', phone2:'conPhone2', email:'conEmail', web:'conWeb', address:'conAddress', note:'conNote'};
// + New > Contact opens the form straight away, with no list to name first. The first contact makes a list called "Contacts",
// which only I see. "Save in" shows when I share contacts with someone, so nobody new is shared without being asked (v181).
const contactBooks = () => owner===uid ? liveLists().filter(l=>l.type==='contacts') : [];
function newContact(){
  if (owner!==uid) return viewOnly();
  openContactForm(null, true);
}
// my own list for new people: never one with a group's name, because that would label them
const plainBook = () => contactBooks().find(l=>peopleOnly(l) && isPlainBook(l.name, tEach('grpContacts')));
function drawSaveIn(){
  const shared=contactGroups(), s=$('conBook'), add=(v, name)=>{ const o=el('option',null,name); o.value=v; s.appendChild(o); };
  s.innerHTML=''; add('', t('ctOnlyMe'));
  for (const b of shared) add(b.id, t('ctSharedList',{name:b.name}));
  s.value=!homeView && shared.some(b=>b.id===listId) ? listId : '';
  $('conBookBox').classList.toggle('hidden', !shared.length);
}
// the labels to pick from: all those in use, and the ones just written
function drawLabelPick(){
  const d=conDraft, box=$('conLabels'); if (!d) return;
  const near=owner===uid ? homePeople() : [...items.values()].map(c=>({labels:labelsIn(c, curList())}));
  box.innerHTML='';
  for (const x of allLabels([...near, {labels:d.known}], lang)){
    const on=hasLabel(d, x), b=el('button','chip'+(on?' on':''),x); b.type='button'; b.dir='auto'; b.dataset.label=x; b.setAttribute('aria-pressed',on?'true':'false');
    b.onclick=()=>{ if (!on && d.labels.length>=LABELS_MAX) return setStatus(t('ctLabelsFull',{n:LABELS_MAX}), true); d.labels=on ? d.labels.filter(y=>nameKey(y)!==nameKey(x)) : [...d.labels, x]; drawLabelPick(); const again=[...box.children].find(e=>e.dataset.label===x); if (again) again.focus({preventScroll:true}); };
    box.appendChild(b);
  }
  const n=el('button','chip ct-newlabel',t('ctNewLabel')); n.type='button'; n.id='conLabelAdd'; n.classList.toggle('hidden', d.writing);
  n.onclick=()=>{ d.writing=true; drawLabelPick(); $('conLabel').focus(); }; box.appendChild(n);
  $('conLabelBox').classList.toggle('hidden', !d.writing);
}
// what was written under "+ New label" goes on the person; false when there is no room for it
function takeLabel(){
  const d=conDraft, i=$('conLabel'), [x]=cleanLabels([i.value]); if (!d || !d.writing) return true;
  if (x && !hasLabel(d, x)){
    if (d.labels.length>=LABELS_MAX){ setStatus(t('ctLabelsFull',{n:LABELS_MAX}), true); return false; }
    // the same label written another way is the one that is there already
    const same=[...$('conLabels').querySelectorAll('[data-label]')].map(e=>e.dataset.label).find(y=>nameKey(y)===nameKey(x)) || x;
    d.labels=[...d.labels, same]; d.known=[...d.known, same];
  }
  i.value=''; d.writing=false; drawLabelPick(); return true;
}
// a name for the list made by the first contact: "Contacts", or "Contacts 2" when something else has that name
function freeListName(name){
  const taken=new Set(allLists().map(l=>nameKey(l.name))); let x=name;
  for (let i=2; taken.has(nameKey(x)); i++) x=name+' '+i;
  return x;
}
function makeContactBook(name){
  const id=doc(collection('ulists/'+uid+'/lists')).id, f={name, emoji:TYPES.contacts.icon, description:'', type:'contacts'}, data={...f, createdAt:Date.now(), createdBy:me||null};
  pendingLists.add(id);
  serverAct('list.create', {id, ...f}, [{path:'ulists/'+uid+'/lists/'+id, op:'set', data}]).catch(err=>{ pendingLists.delete(id); handleWriteError(err); });
  lists=[...lists.filter(l=>l.id!==id), {id, ...data}];
  return id;
}
function openContactForm(c, anywhere){
  if (!anywhere && !canEdit()) return viewOnly();
  conDraft={anywhere:!!anywhere,
    id:c?c.id:null, front:c?cardOf(c,'front'):null, back:c?cardOf(c,'back'):null, busy:false, sure:false, writing:false, labels:c ? [...labelsIn(c, curList())] : []};
  conDraft.known=[...conDraft.labels]; $('conLabel').value='';
  $('conTitle').textContent=t(c?'ctEditTitle':'ctAdd'); $('conSave').textContent=t('save');
  for (const k in CON_INPUTS) $(CON_INPUTS[k]).value = c && c[k] ? c[k] : '';
  showMoreFields(!!c && !!(c.phone2 || c.web || c.address));
  $('conDel').classList.toggle('hidden', !c); $('conDel').textContent=t('delete');
  if (anywhere) drawSaveIn(); else $('conBookBox').classList.add('hidden');
  renderCardPick(); drawLabelPick(); $('conSheet').classList.remove('hidden');
  $('conSheet').querySelector('.box').scrollTop=0;   // once it shows: a hidden box keeps its old place
}
function showMoreFields(on){ $('conMoreBox').classList.toggle('hidden', !on); $('conMore').classList.toggle('hidden', on); }
function closeContactForm(){ conDraft=null; const s=$('conSheet'); if (s) s.classList.add('hidden'); }
function renderCardPick(){
  const box=$('conCard'), d=conDraft; box.innerHTML=''; if (!d) return;
  const big=(id, ic, label, side, camera)=>{ const b=el('button','ct-pick'); b.type='button'; b.id=id; b.disabled=d.busy; const i=el('i',null,ic); i.setAttribute('aria-hidden','true'); b.append(i, el('span',null,label)); b.onclick=()=>pickCard(side, camera); return b; };
  if (d.busy) box.appendChild(el('p','sub ct-busy',t('photoAdding')));
  if (!d.front && !d.back){ box.append(big('conCam','📷',t('ctTake'),'front',true), big('conGal','🖼️',t('ctChoose'),'front',false)); return; }
  for (const side of ['front','back']){
    const p=d[side], name=t(side==='front' ? 'ctFront' : 'ctBackSide');
    if (!p){ box.appendChild(big(side==='front'?'conAddFront':'conAddBack','📷',t(side==='front' ? 'ctAddFront' : 'ctAddBack'),side,false)); continue; }
    const w=el('div','ct-picked'); w.dataset.side=side;
    const b=el('button','ct-pic'); b.type='button'; b.disabled=d.busy; b.setAttribute('aria-label',t('photoChange')+': '+name); const im=document.createElement('img'); im.alt=''; im.src=thumbSrc(p.data||p.thumb); b.appendChild(im); b.onclick=()=>pickCard(side,false);
    if (p.id) photoSrc(photoPath(p.id)).then(src=>{ im.src=src; }).catch(()=>{});
    const x=el('button','ct-x','✕'); x.type='button'; x.disabled=d.busy; x.setAttribute('aria-label',t('photoRemove')+': '+name); x.onclick=()=>{ d[side]=null; renderCardPick(); };
    w.append(b, x, el('small',null,name)); box.appendChild(w);
  }
}
async function pickCard(side, camera){
  const d=conDraft; if (!d || d.busy) return;
  if (navigator.onLine===false) return setStatus(t('photoOffline'), true);
  const file=await pickPhoto({camera}); if (!file || conDraft!==d) return;
  d.busy=true; renderCardPick();
  try{ d[side]=await shrinkPhoto(file); }catch(e){ setStatus(t('photoNotPicture'), true); }
  d.busy=false; if (conDraft===d) renderCardPick();
}
function saveContact(){
  const d=conDraft; if (!d) return closeContactForm();
  if (d.busy) return setStatus(t('photoAdding'));
  const v={}; for (const k in CON_INPUTS) v[k]=$(CON_INPUTS[k]).value.trim().slice(0, k==='name' ? 80 : CONTACT_FIELDS[k]);
  if (!v.name){ $('conName').focus(); return setStatus(t('ctNeedName'), true); }
  if (v.email && !mailLink(v.email)){ $('conEmail').focus(); return setStatus(t('ctBadEmail'), true); }
  if (!takeLabel()) return $('conLabel').focus();
  const old=d.id ? items.get(d.id) : null; if (d.id && !old) return closeContactForm();
  const shots=['front','back'].filter(s=>d[s] && d[s].data && !(old && d[s]===cardOf(old,s))), gone=old ? ['front','back'].filter(s=>!d[s] && old[CARD_SIDES[s]]) : [];
  // the photos aren't kept for later on this phone (too big): keep the form, so nothing is lost
  if ((shots.length || gone.length) && navigator.onLine===false) return setStatus(t('photoOffline'), true);
  if (d.anywhere){
    if (owner!==uid) return viewOnly();
    let book=$('conBook').value;
    if (book && !contactGroups().some(b=>b.id===book)) return drawSaveIn();   // deleted or no longer shared meanwhile
    if (!book){
      if (!(listsLoaded && sharedLoaded) && navigator.onLine!==false) return setStatus(t('loading'));   // there may be a contacts list this phone doesn't know yet
      book=(plainBook()||{}).id || makeContactBook(freeListName(t('grpContacts')));
    }
    if (contactLabel && !hasLabel(d, contactLabel)) contactLabel='';   // or the new person wouldn't show
    // save there, then show everyone, the new contact among them
    if (listId!==book) openList(uid, book);
    closeContactForm(); showPeople();
  }
  closeContactForm();
  const at=here(), base=curBase; let id=d.id, sent=Promise.resolve(true);
  const act=(name, args, ops)=>serverAct(name, args, ops).then(()=>true, e=>{ handleWriteError(e); return false; });
  if (!old){
    const data={qty:1, cat:'other', done:false, addedBy:me||null, doneBy:null, createdAt:Date.now(), labels:d.labels}, args={labels:d.labels}; for (const k in v) if (v[k]) data[k]=args[k]=v[k];
    id=db.collection('items').doc().id; items.set(id, {id, ...data});
    sent=act('contact.add', {...at, id, ...args}, [{path:base+'items/'+id, op:'set', data}]);
    setStatus(t('ctAdded',{name:v.name}));
  } else {
    const args={}, data={}, nx={...old};
    for (const k in v) if (v[k]!==(old[k]||'')){ args[k]=v[k]; data[k]=v[k]||removeField(); if (v[k]) nx[k]=v[k]; else delete nx[k]; }
    if (!sameLabels(d.labels, labelsIn(old, curList()))) args.labels=data.labels=nx.labels=d.labels;
    if (Object.keys(args).length) sent=act('contact.update', {...at, id, ...args}, [{path:base+'items/'+id, op:'update', data}]);
    for (const s of gone) nx[CARD_SIDES[s]]=null;
    items.set(id, nx);
  }
  if (shots.length) cardsOnTheWay.set(id, Object.fromEntries(shots.map(s=>[s,d[s]])));
  render();
  if (shots.length || gone.length) sendCards(sent, at, base, id, shots.map(s=>[s,d[s]]), gone.map(s=>old[CARD_SIDES[s]].id));
}
// after the contact itself is saved: its card's photos, one after the other
async function sendCards(sent, at, base, id, shots, gone){
  try{
    if (!await sent) return;
    for (const p of gone) await sendNow('photo.remove', {...at, id:p, item:id});
    const added=[];
    for (const [side, shot] of shots){ const p=doc(collection(base+'photos')).id; await sendNow('photo.add', {...at, id:p, item:id, side, data:shot.data, thumb:shot.thumb}); added.push([CARD_SIDES[side], p]); }
    if (added.length && curBase===base) await cardsArrived(id, added);
  }catch(e){ setStatus(t('ctCardFailed'), true); }
  finally{ cardsOnTheWay.delete(id); if (curBase===base || homeView) render(); }
}
// keep showing the picked photo until the saved one has reached this phone (or for 5 seconds)
async function cardsArrived(id, added){
  const before=Date.now();
  while (Date.now()-before<5000 && items.has(id) && !added.every(([k,p])=>(items.get(id)[k]||{}).id===p)) await new Promise(r=>setTimeout(r,100));
}
$('conLabel').onkeydown=e=>{ if (e.key==='Enter'){ e.preventDefault(); if (takeLabel()) $('conLabelAdd').focus({preventScroll:true}); } };
$('conCancel').onclick=closeContactForm;
$('conSave').onclick=saveContact;
$('conMore').onclick=()=>{ showMoreFields(true); $('conPhone2').focus(); };
$('conSheet').onclick=e=>{ if(e.target.id==='conSheet') closeContactForm(); };
// deleting takes a second tap: the details and the card's photos can't be brought back
$('conDel').onclick=()=>{
  const d=conDraft; if (!d || !d.id) return;
  if (!d.sure){ d.sure=true; $('conDel').textContent=t('ctDelSure'); return; }
  const c=items.get(d.id); closeContactForm(); contactId=null; removeItem(d.id); if (contactFromHome && !homeView) goHome(); if (c) setStatus(t('ctDeleted',{name:c.name}));
};
document.addEventListener('keydown', e=>{ if (e.key!=='Escape') return; if (conDraft) closeContactForm(); else if (contactOpen() && !homeView && !document.querySelector('.sheet:not(.hidden), .photo-view')) closeContact(); });
// ---- savings circle (ROSCA, جمعية): lists of type "circle" hold one entry per member ----
// Everyone pays the list's amount every round and one member receives the whole pot, until each has had a turn (see
// circleSummary in list-logic.js). First the members are added and put in order; "Start" fixes them and the amount.
// Then each round is ticked off: who paid, and that the pot was handed over.
const isCircle = () => hasList() && curType()==='circle';
let circleView={key:'', round:0};   // the round looked at with ‹ ›; 0 = the current one
const circleKey = () => owner+'/'+listId;
const circleNow = () => circleSummary([...items.values()], curList());
const memberName = m => m.uid===uid ? m.name+' ('+t('sYou')+')' : m.name;
const circleDay = ms => ms ? fmtShortDate(ms) : '';
function renderCircle(){
  const ro=!canEdit(), l=curList()||{}, every=[...items.values()];
  const C=circleSummary(every, l), waiting=!itemsSeen && !every.length;
  if (mode!=='plan') mode='plan';
  if (circleView.key!==circleKey()) circleView={key:circleKey(), round:0};
  if (circleView.round>C.n) circleView.round=0;
  $('summary').textContent = waiting ? t('loading') : !C.n ? t('homeEmptyCollect') : !C.started ? t('ciHomeNew',{n:peopleCount(C.n)})
    : C.done ? t('ciHomeDone',{n:C.n}) : t('ciHome',{i:C.now, n:C.n, name:C.rounds[C.now-1].who.name});
  $('bar').parentElement.classList.add('hidden');
  $('mPlan').classList.add('on'); $('mHist').classList.remove('on');
  $('catPick').classList.add('hidden'); $('catPick').dataset.type='';
  $('addbar').classList.add('hidden');
  const canAdd=!ro && !C.started;
  document.body.style.paddingBottom = canAdd ? 'calc(env(safe-area-inset-bottom) + 96px)' : 'calc(env(safe-area-inset-bottom) + 24px)';
  const main=$('main'); main.innerHTML=''; main.className='budget circle';
  if (ro) roNote(main);
  if (waiting){ main.appendChild(loadingBlock(t('loadingList'))); return; }
  const hit = m => !itemQuery || matches(m.name+' '+(m.note||''), itemQuery);
  if (!C.n){
    const e=el('div','empty'); e.innerHTML='<b>🪙</b>'; e.appendChild(document.createTextNode(t(ro?'cEmptyRo':'ciEmpty'))); main.appendChild(e);
  } else {
    if (C.started) circleRound(main, C, ro, hit); else main.appendChild(circleSetup(C, l, ro));
    if (itemQuery){
      main.appendChild(el('div','label search-count', t('searchCount',{n:C.order.filter(hit).length, q:itemQuery})));
      const oh=otherHitsEl(); if(oh) main.appendChild(oh);
      if (!C.order.some(hit)){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e); }
    }
    if (C.order.some(hit)) main.appendChild(circleTurns(C, ro, hit));
    if (C.joined.some(x=>x.owes && hit(x.who))) main.appendChild(circleJoined(C, ro, hit));
    if (C.left.some(x=>hit(x.who))) main.appendChild(circleLeft(C, ro, hit));
  }
  if (canAdd){ const f=el('button','split-fab','+ '+t('cAddPerson')); f.type='button'; f.id='addMemberBtn'; f.onclick=()=>openCircle(null); main.appendChild(f); }
}
// a label, a big amount and what it is made of
function circleBig(label, value, sub){
  const big=el('div','cc-big'); big.appendChild(el('span','cc-lbl',label)); const v=el('b','cc-amt',value); v.dir='ltr'; big.appendChild(v);
  if (sub) big.appendChild(el('span','cc-goal',sub));
  return big;
}
// before the start: what each round will be worth, when it runs, and the Start button
function circleSetup(C, l, ro){
  const card=el('section','budget-card circle-card'); card.id='circleCard';
  card.appendChild(circleBig(t('ciPot'), money(C.pot), t('ciPotIs',{n:peopleCount(C.n), each:money(C.each)})));
  card.appendChild(el('p','ci-line','📅 '+t('ciRuns',{every:t('ciEvery_'+(l.every||'month')), from:circleDay(C.rounds[0].date), to:circleDay(C.rounds[C.n-1].date)})));
  if (!ro){
    const b=el('button','btn btn-primary ci-go',t('ciStart')); b.type='button'; b.id='circleStart'; b.disabled=C.n<CIRCLE_MIN; b.onclick=()=>startCircle(true);
    card.append(b, el('p','ci-hint',t(C.n<CIRCLE_MIN ? 'ciNeedTwo' : 'ciStartHint')));
  }
  return card;
}
// a round: whose turn it is, how much of the pot is in, handing it over, and who has paid
function circleRound(main, C, ro, hit){
  const cur=C.now||C.n, i=circleView.round||cur, R=C.rounds[i-1];
  const go=n=>{ circleView.round = n===cur ? 0 : n; render(); };
  if (C.done) main.appendChild(el('div','ci-done',t('ciAllDone',{n:C.n})));
  const card=el('section','budget-card circle-card lvl-ok'); card.id='circleCard'; card.dataset.round=i;
  const nav=el('div','ci-nav'), arrow=(id, n, label, sign)=>{ const b=el('button','ci-arrow',sign); b.type='button'; b.id=id; b.disabled=n<1||n>C.n; b.setAttribute('aria-label',t(label)); b.onclick=()=>go(n); return b; };
  const mid=el('div','ci-mid'); mid.append(el('b',null,t('ciRoundOf',{i, n:C.n})), el('span',null,circleDay(R.date)));
  nav.append(arrow('circlePrev', i-1, 'ciPrev', '‹'), mid, arrow('circleNext', i+1, 'ciNext', '›')); card.appendChild(nav);
  const who=el('div','ci-who'), av=el('span','sw-av',colInitials(R.who.name)); av.style.background=avatarColor(R.who.name);
  who.append(av, circleBig(t(R.given ? 'ciReceived' : 'ciReceives',{name:memberName(R.who)}), money(R.pot))); card.appendChild(who);
  const bar=el('div','bc-bar'), fill=el('i'); fill.style.width=Math.round(R.paidCount*100/(R.people.length||1))+'%'; bar.appendChild(fill); card.appendChild(bar);
  card.appendChild(el('div','cc-goal',t('ciPaidOf',{a:money(R.collected), i:R.paidCount, n:R.people.length})));
  if (R.settled.length) card.appendChild(el('p','ci-less',t('ciSettled',{names:R.settled.map(m=>m.name).join(t('sComma')), amount:money(C.each*R.settled.length)})));
  if (R.given){
    const g=el('div','ci-given'); g.appendChild(el('span',null,'✓ '+t('ciGivenOn',{date:circleDay(R.given)})));
    if (!ro && i===C.given){ const u=el('button','link-btn',t('ciTakeBack')); u.type='button'; u.id='circleUndo'; u.onclick=()=>givePot(R.who, false); g.appendChild(u); }
    card.appendChild(g);
  } else if (!ro && i===C.now){
    const b=el('button','btn btn-primary ci-go',t('ciGive',{name:R.who.name})); b.type='button'; b.id='circleGive'; b.onclick=()=>givePot(R.who, true); card.appendChild(b);
    // only once everybody has paid; until then it says who hasn't
    if (R.waiting.length){ b.disabled=true; const h=el('p','ci-hint','🔒 '+t('ciGiveWait',{names:circleNames(R.waiting)})); h.id='circleWait'; b.setAttribute('aria-describedby',h.id); card.appendChild(h); }
  }
  main.appendChild(card);
  // payments missing from rounds that are over: a tap goes to the first of them
  const late=C.late.filter(x=>x.round!==i);
  if (late.length){ const b=el('button','ci-late','⚠️ '+t('ciLate',{names:[...new Set(late.map(x=>x.who.name))].slice(0,3).join(t('sComma')), n:late.length})); b.type='button'; b.id='circleLate'; b.onclick=()=>go(late[0].round); main.appendChild(b); }
  const shown=R.people.filter(hit);
  for (const [key, list, id] of [['cWaiting', shown.filter(m=>!circlePaid(m,i)), 'circleWaiting'], ['cPaidList', shown.filter(m=>circlePaid(m,i)), 'circlePaid']]){
    if (!list.length) continue;
    const g=el('section','bx-card split-exps col-list'+(id==='circleWaiting'?' waiting':'')); g.id=id;
    const h=el('div','se-head'), sum=el('span',null,money(C.each*list.length)); sum.dir='ltr'; h.append(el('b',null,t(key)+' · '+list.length), sum); g.appendChild(h);
    for (const m of list) g.appendChild(circlePayRow(C, m, i, ro));
    main.appendChild(g);
  }
}
// up to three names, then how many more
const circleNames = ms => { const names=ms.slice(0, ms.length>3 ? 2 : 3).map(m=>m.name).join(t('sComma')); return ms.length>3 ? t('ciMore',{names, n:ms.length-2}) : names; };
function circlePayRow(C, m, round, ro){
  const at=m.pays && +m.pays[round], row=el('div','sx-row col-row ci-pay'+(at?'':' waiting')); row.dataset.id=m.id;
  const av=el('span','sw-av',colInitials(m.name)); av.style.background=avatarColor(m.name);
  const body=el('div','sx-body'); body.append(el('b',null,memberName(m)), el('span','sx-desc',at ? t('ciPaidOn',{date:circleDay(at)}) : '⏳ '+t(m.leftAt ? 'ciLeftOwes' : 'cNotYet')));
  const amt=el('b','sx-amt',money(C.each)); amt.dir='ltr'; row.append(av, body, amt);
  if (!ro){
    const b=el('button',at ? 'link-btn ci-unpay' : 'sw-settle col-mark', at ? t('ciUndo') : '✓ '+t('cMarkPaid')); b.type='button';
    b.setAttribute('aria-label', (at ? t('ciUndo') : t('cMarkPaid'))+': '+m.name);
    b.onclick=()=>payCircle(m, round, !at); row.appendChild(b);
  }
  return row;
}
// everybody's turn, in order, with its day; tapping someone changes their name or turn
function circleTurns(C, ro, hit){
  const g=el('section','bx-card split-exps ci-turns'); g.id='circleTurns';
  const h=el('div','se-head'); h.appendChild(el('b',null,t('ciTurns')));
  if (!ro && !C.started && C.n>1){ const b=el('button','link-btn','🎲 '+t('ciDraw')); b.type='button'; b.id='circleDraw'; b.onclick=()=>{ orderCircle(drawLots(C.order.map(m=>m.id))); setStatus(t('ciDrawn')); }; h.appendChild(b); }
  if (!ro && C.started && !C.done){ const b=el('button','link-btn','+ '+t('cAddPerson')); b.type='button'; b.id='addLateBtn'; b.onclick=()=>openCircle(null); h.appendChild(b); }
  g.appendChild(h);
  for (const R of C.rounds){
    if (!hit(R.who)) continue;
    const now=C.started && R.round===C.now, row=el('div','sx-row ci-turn'+(R.given?' given':'')+(now?' now':'')); row.dataset.id=R.who.id;
    const body=el('div','sx-body'); body.append(el('b',null,memberName(R.who)), el('span','sx-desc',circleDay(R.date))); if (R.who.joined>1) body.appendChild(el('span','sx-desc',t('ciJoinedIn',{i:R.who.joined}))); if (R.who.was) body.appendChild(el('span','sx-desc',t('ciTookFrom',{name:R.who.was}))); if (R.who.note) body.appendChild(el('span','sx-desc sx-note',R.who.note));
    row.append(el('span','ci-num',String(R.round)), body);
    if (R.who.leftAt) row.appendChild(el('span','tag ci-out',t('ciLeftTag')));
    if (R.given || now) row.appendChild(el('span','tag'+(R.given?' tag-edit':''),t(R.given ? 'ciGot' : 'ciNow')));
    if (!ro){ row.tabIndex=0; row.setAttribute('role','button'); row.onclick=()=>openCircle(R.who); row.onkeydown=k=>{ if(k.key==='Enter') openCircle(R.who); }; }
    g.appendChild(row);
  }
  return g;
}
// the people who joined after the start and still have earlier rounds to pay, each to whoever received that round
function circleJoined(C, ro, hit){
  const g=el('section','bx-card split-exps ci-left'); g.id='circleJoined';
  const h=el('div','se-head'); h.appendChild(el('b',null,t('ciJoinedTitle'))); g.appendChild(h);
  for (const J of C.joined){
    if (!J.owes || !hit(J.who)) continue;
    const box=el('div','ci-gone'), row=el('div','sx-row col-row ci-pay'), av=el('span','sw-av',colInitials(J.who.name)), body=el('div','sx-body'); box.dataset.id=J.who.id; av.style.background=avatarColor(J.who.name);
    body.append(el('b',null,memberName(J.who)), el('span','sx-desc',t('ciJoinedIn',{i:J.who.joined})), el('span','sx-desc',t('ciCatchUp',{amount:money(J.owes)}))); row.append(av, body); box.appendChild(row);
    for (const d of J.dues){
      const r=el('div','ci-back'+(d.at?' done':'')); r.dataset.round=d.round; r.appendChild(el('span',null,t('ciPaysTo',{amount:money(C.each), name:d.to.name})));
      if (!ro){ const b=el('button',d.at ? 'link-btn' : 'sw-settle', d.at ? t('ciUndo') : '✓ '+t('cMarkPaid')); b.type='button'; b.setAttribute('aria-label',b.textContent+': '+d.to.name); b.onclick=()=>payCircle(J.who, d.round, !d.at); r.appendChild(b); }
      box.appendChild(r);
    }
    g.appendChild(box);
  }
  return g;
}
// the people who left: what they get back and from whom, or what they still owe after receiving the pot
function circleLeft(C, ro, hit){
  const g=el('section','bx-card split-exps ci-left'); g.id='circleLeft';
  const h=el('div','se-head'); h.appendChild(el('b',null,t('ciLeftTitle'))); g.appendChild(h);
  const act=(label, cls, fn, aria)=>{ const b=el('button',cls,label); b.type='button'; if (aria) b.setAttribute('aria-label',label+': '+aria); b.onclick=fn; return b; };
  for (const L of C.left){
    if (!hit(L.who)) continue;
    const box=el('div','ci-gone'); box.dataset.id=L.who.id;
    const row=el('div','sx-row col-row ci-pay'), av=el('span','sw-av',colInitials(L.who.name)); av.style.background=avatarColor(L.who.name);
    const body=el('div','sx-body'); body.append(el('b',null,memberName(L.who)), el('span','sx-desc',t('ciLeftOn',{date:circleDay(+L.who.leftAt)})));
    body.appendChild(el('span','sx-desc',!L.amount ? t(L.out ? 'ciNothingBack' : 'ciOwesNothing') : !L.out ? t('ciOwes',{amount:money(L.amount), n:L.owes}) : t(L.settled ? 'ciGotBack' : 'ciGetsBack',{amount:money(L.amount)})));
    row.append(av, body);
    if (!ro && (!L.out || L.canReturn)) row.appendChild(act(t('ciUndo'), 'link-btn ci-return', ()=>leaveCircle(L.who, false), L.who.name));
    box.appendChild(row);
    if (!L.out && L.amount && !ro) box.appendChild(act('✓ '+t('ciPaidRest',{amount:money(L.amount)}), 'btn btn-soft ci-rest', ()=>payRest(L.who)));
    if (L.out) for (const x of L.back){
      const r=el('div','ci-back'); r.dataset.from=x.from; r.appendChild(el('span',null,x.from==='pot' ? t('ciBackPot',{amount:money(x.amount)}) : t('ciBackFrom',{name:x.who ? x.who.name : '•', amount:money(x.amount)})));
      if (!ro) r.appendChild(act(x.at ? t('ciUndo') : '✓ '+t('ciBackDone'), x.at ? 'link-btn' : 'sw-settle', ()=>giveBack(L.who, x.from, !x.at), x.who ? x.who.name : ''));
      if (x.at) r.classList.add('done');
      box.appendChild(r);
    }
    g.appendChild(box);
  }
  return g;
}
// ---- changes ----
function startCircle(on){
  if (!canEdit()) return viewOnly();
  const o=owner, id=listId, at=Date.now(), order=circleNow().order;
  lists=lists.map(x=>x.id===id ? {...x, startedAt:on?at:0} : x);
  if (on) order.forEach((m,k)=>items.set(m.id, {...m, turn:k+1}));
  circleView.round=0; render(); if (on) window.scrollTo(0,0); setStatus(t(on ? 'ciStarted' : 'ciReopened'));
  change('circle.start', {...here(), on}, [{path:'ulists/'+o+'/lists/'+id, op:'merge', data:{startedAt:on ? at : removeField()}}, ...(on ? order.map((m,k)=>({path:P('items/'+m.id), op:'merge', data:{turn:k+1}})) : [])]);
}
function payCircle(m, round, paid){
  if (!canEdit()) return viewOnly();
  const now=Date.now(), pays={...m.pays}; if (paid) pays[round]=now; else delete pays[round];
  items.set(m.id, {...m, pays}); render();
  setStatus(paid ? t('cMarkedPaid',{name:m.name, amount:money((curList()||{}).each||0)}) : t('ciUnpaid',{name:m.name}));
  change('circle.pay', {...here(), id:m.id, round, paid}, [{path:P('items/'+m.id), op:'merge', data:{pays:{[round]:paid ? now : removeField()}}}]);
}
function givePot(m, given){
  if (!canEdit()) return viewOnly();
  if (!given && circleNow().left.some(x=>x.out && x.who.owed && x.who.owed[m.id])) return setStatus(t('ciLeftErr'), true);
  const R=circleNow().rounds.find(r=>r.who.id===m.id)||{waiting:[]};
  if (given && R.waiting.length) return setStatus(t('ciGiveWait',{names:circleNames(R.waiting)}), true);
  const now=Date.now(), pot=money(R.pot||0);
  circleView.round=0; items.set(m.id, {...m, gotAt:given ? now : 0}); render(); window.scrollTo(0,0);
  setStatus(given ? t('ciGiven',{name:m.name, amount:pot}) : t('ciTaken',{name:m.name}));
  change('circle.payout', {...here(), id:m.id, given}, [{path:P('items/'+m.id), op:'merge', data:{gotAt:given ? now : removeField()}}]);
}
function leaveCircle(m, on){
  if (!canEdit()) return viewOnly();
  const now=Date.now(), ops=[], put=(x, nx, data)=>{ items.set(x.id, {...x, ...nx}); ops.push({path:P('items/'+x.id), op:'merge', data}); };
  const gone={leftAt:0, leftTurn:0, leftGot:0, owed:{}}, forget={leftAt:removeField(), leftTurn:removeField(), leftGot:removeField(), owed:removeField()};
  const turns=order=>order.forEach((x,k)=>{ if (x.turn!==k+1) put(items.get(x.id), {turn:k+1}, {turn:k+1}); });
  if (!on){
    const C=circleNow(), order=C.order.slice();
    if (!m.gotAt) order.splice(Math.min(Math.max((+m.leftTurn||0)-1, C.given), C.n), 0, m);
    put(m, gone, forget); turns(order);
  } else {
    const plan=leavePlan([...items.values()], m.id, curList()); if (!plan) return;
    if (plan.blocked) return setStatus(t(plan.blocked==='ahead' ? 'ciAheadErr' : 'ciAlone'), true);
    if (plan.got) put(m, {leftAt:now}, {leftAt:now});
    else {
      const back={}, last=plan.rounds+1;
      for (const x of plan.ahead){ back[x.id]=now; const pays={...x.pays}; delete pays[last]; put(x, {pays}, {pays:{[last]:removeField()}}); }
      const data={leftAt:now, leftTurn:plan.turn, leftGot:plan.given, owed:plan.owed, back}; put(m, data, data); turns(plan.rest);
    }
  }
  circleView.round=0; render(); setStatus(t(on ? 'ciLeftDone' : 'ciReturned',{name:m.name}));
  change('circle.leave', {...here(), id:m.id, on}, ops);
}
function giveBack(m, from, given){
  if (!canEdit()) return viewOnly();
  const now=Date.now(), back={...m.back}; if (given) back[from]=now; else delete back[from];
  items.set(m.id, {...m, back}); render();
  change('circle.refund', {...here(), id:m.id, from, given}, [{path:P('items/'+m.id), op:'merge', data:{back:{[from]:given ? now : removeField()}}}]);
}
function payRest(m){
  if (!canEdit()) return viewOnly();
  const now=Date.now(), C=circleNow(), pays={}; for (const r of C.rounds) if (!circlePaid(m, r.round)) pays[r.round]=now;
  items.set(m.id, {...m, pays:{...m.pays, ...pays}}); render(); setStatus(t('cMarkedPaid',{name:m.name, amount:money(C.each*Object.keys(pays).length)}));
  change('circle.payrest', {...here(), id:m.id}, [{path:P('items/'+m.id), op:'merge', data:{pays}}]);
}
// ---- someone wants to leave: another person takes their place, or they go and the money is settled ----
let lvDraft=null;   // {id, uid (of the new person)}
function openLeave(m){
  const plan=leavePlan([...items.values()], m.id, curList()); if (!plan) return;
  lvDraft={id:m.id, uid:null}; $('lvName').value='';
  $('lvTitle').textContent=t('ciLeaveTitle',{name:m.name});
  $('lvState').textContent=t(plan.got ? 'ciLeaveGot' : 'ciLeaveNot',{name:m.name, paid:money(plan.paid)});
  $('lvTakeText').textContent=t(plan.got ? (plan.rest ? 'ciTakeGot' : 'ciTakeSame') : (plan.paid ? 'ciTakeNot' : 'ciTakeSame'),{name:m.name, amount:money(plan.got ? plan.rest : plan.paid)});
  $('lvGoTitle').textContent=t('ciGoTitle'); $('lvGo').textContent=t('ciGoBtn',{name:m.name});
  const names=(plan.from||[]).map(x=>x.name).join(t('sComma'));
  $('lvGoText').textContent = plan.blocked ? t(plan.blocked==='ahead' ? 'ciAheadErr' : 'ciAlone')
    : plan.got ? t(plan.rest ? 'ciGoGot' : 'ciOwesNothing',{name:m.name, amount:money(plan.rest), n:plan.rounds})
    : [t('ciGoNot',{n:plan.rounds, pot:money(plan.pot)}), names && t('ciGoFrom',{names, each:money((curList()||{}).each||0)}), plan.inHand && t('ciGoHand',{amount:money(plan.inHand)}), !plan.paid && t('ciNothingBack')].filter(Boolean).join(' ');
  $('lvGo').disabled=!!plan.blocked;
  $('lvGo').closest('.lv-opt').classList.toggle('hidden', !!m.leftAt);
  renderLeavePeople(); $('leaveSheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (lvDraft) renderLeavePeople(); });
}
function renderLeavePeople(){
  const box=$('lvPeople'); box.innerHTML='';
  const taken=new Set([...items.values()].map(x=>x.uid).filter(Boolean)), people=peopleNow().filter(p=>!taken.has(p.uid));
  box.classList.toggle('hidden', !people.length);
  for (const x of people){
    const on=lvDraft.uid===x.uid, b=el('button','chip'+(on?' on':''), x.uid===uid ? t('sYou') : x.name||'•'); b.type='button'; b.setAttribute('aria-pressed',String(on));
    b.onclick=()=>{ if (on) lvDraft.uid=null; else { lvDraft.uid=x.uid; $('lvName').value=x.name||''; } renderLeavePeople(); };
    box.appendChild(b);
  }
}
function closeLeave(){ lvDraft=null; $('leaveSheet').classList.add('hidden'); }
function takePlace(){
  const d=lvDraft, m=d && items.get(d.id), name=$('lvName').value.trim().slice(0,80); if (!m) return closeLeave();
  if (!name){ $('lvName').focus(); return setStatus(t('cNeedName'), true); }
  closeLeave();
  const nx={...m, name, was:m.name, note:'', leftAt:0}; if (d.uid) nx.uid=d.uid; else delete nx.uid;
  items.set(m.id, nx); render(); setStatus(t('ciTaken2',{name, was:m.name}));
  change('circle.takeover', {...here(), id:m.id, name, uid:d.uid||null}, [{path:P('items/'+m.id), op:'merge', data:{name, was:m.name, note:'', leftAt:removeField(), uid:d.uid||removeField()}}]);
}
$('lvName').addEventListener('input', ()=>{ if (lvDraft && lvDraft.uid){ lvDraft.uid=null; renderLeavePeople(); } });
$('lvCancel').onclick=closeLeave;
$('lvTake').onclick=takePlace;
$('lvGo').onclick=()=>{ const m=lvDraft && items.get(lvDraft.id); closeLeave(); if (m) leaveCircle(m, true); };
$('leaveSheet').onclick=e=>{ if(e.target.id==='leaveSheet') closeLeave(); };
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && lvDraft) closeLeave(); });
function orderCircle(ids){
  ids.forEach((id,k)=>{ const m=items.get(id); if (m) items.set(id, {...m, turn:k+1}); }); render();
  change('circle.order', {...here(), ids}, ids.map((id,k)=>({path:P('items/'+id), op:'merge', data:{turn:k+1}})));
}
// ---- the member form: who (one of the people sharing it, or any name), their turn and a note ----
let cirDraft=null;   // {id (when changing one), uid}
function openCircle(m){
  if (!canEdit()) return viewOnly();
  const C=circleNow();
  if (!m && C.n>=CIRCLE_MAX) return setStatus(t('ciFull',{n:CIRCLE_MAX}), true);
  cirDraft={id:m?m.id:null, uid:m&&m.uid?m.uid:null};
  $('cirTitle').textContent=t(m?'ciEditPerson':'cAddPerson'); $('cirSave').textContent=t(m?'save':'cAddPerson');
  $('cirName').value=m?m.name:''; $('cirNote').value=m&&m.note?m.note:'';
  // the turns that are still open; someone who received the pot keeps theirs
  const sel=$('cirTurn'); sel.innerHTML='';
  const late=!m && C.started;   // joining a circle that has started: one more round, the last unless they choose another
  $('cirTurnBox').classList.toggle('hidden', late ? false : !m || !!m.gotAt || C.n<2);
  if (m) for (const R of C.rounds) if (!R.given){ const o=document.createElement('option'); o.value=String(R.round); o.textContent=R.round+' · '+circleDay(R.date); o.selected=R.who.id===m.id; sel.appendChild(o); }
  if (late){
    for (let r=C.given+1; r<=C.n+1; r++){ const o=document.createElement('option'); o.value=String(r); o.textContent=r+' · '+circleDay(circleDate((curList()||{}).startDay, (curList()||{}).every, r)); o.selected=r===C.n+1; sel.appendChild(o); }
    $('cirJoin').textContent=[t('ciJoinHint',{n:C.n+1, pot:money(C.each*(C.n+1-C.settled))}), C.given && t('ciJoinDues',{amount:money(C.each*C.given), each:money(C.each), names:C.rounds.slice(0,C.given).map(r=>r.who.name).join(t('sComma'))})].filter(Boolean).join(' ');
  }
  $('cirJoin').classList.toggle('hidden', !late);
  // fixed once started; before anything is paid the circle can be opened again
  $('cirDel').classList.toggle('hidden', !m || (C.started && !(m.joined && !m.gotAt && !Object.keys(m.pays||{}).length)));
  $('cirLeave').classList.toggle('hidden', !m || !C.started); $('cirReopen').classList.toggle('hidden', !C.started || !C.untouched);
  renderCircleForm(); $('cirSheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (cirDraft) renderCircleForm(); });
  if (!m) focusFirst('cirName', 50);
}
function renderCircleForm(){
  if (!cirDraft) return;
  const people=peopleNow(), order=[...people.filter(p=>p.uid===uid), ...people.filter(p=>p.uid!==uid)];
  const box=$('cirPeople'); box.innerHTML='';
  for (const id of ['cirPeople','cirPeopleHint']) $(id).classList.toggle('hidden', !order.length);
  for (const x of order){
    const on=cirDraft.uid===x.uid, b=el('button','chip'+(on?' on':''), x.uid===uid ? t('sYou') : x.name||'•'); b.type='button'; b.dataset.uid=x.uid; b.setAttribute('aria-pressed',String(on));
    b.onclick=()=>{ if (on) cirDraft.uid=null; else { cirDraft.uid=x.uid; $('cirName').value=x.name||''; } renderCircleForm(); };
    box.appendChild(b);
  }
}
$('cirName').addEventListener('input', ()=>{
  if (!cirDraft || !cirDraft.uid) return;
  const p=peopleNow().find(x=>x.uid===cirDraft.uid);
  if (!p || nameKey(p.name)!==nameKey($('cirName').value)){ cirDraft.uid=null; renderCircleForm(); }
});
function closeCircle(){ cirDraft=null; $('cirSheet').classList.add('hidden'); }
function saveCircle(){
  if (!cirDraft) return closeCircle();
  const name=$('cirName').value.trim().slice(0,80), note=$('cirNote').value.trim().slice(0,120), d=cirDraft;
  if (!name){ $('cirName').focus(); return setStatus(t('cNeedName'), true); }
  const turn=+$('cirTurn').value||0;
  closeCircle();
  if (!d.id){
    const C=circleNow(), order=C.order, late=C.started, at=late ? turn||C.n+1 : order.length ? order[order.length-1].turn+1 : 1, data={name, turn:at, ...(late ? {joined:C.given+1} : {}), note, qty:1, cat:'other', done:false, addedBy:me||null, doneBy:null, createdAt:Date.now(), ...(d.uid ? {uid:d.uid} : {})};
    const ref=db.collection('items').doc();
    const ops=[{path:P('items/'+ref.id), op:'set', data}];
    if (late) order.forEach((x,k)=>{ if (k+1>=at){ items.set(x.id, {...x, turn:k+2}); ops.push({path:P('items/'+x.id), op:'merge', data:{turn:k+2}}); } });
    items.set(ref.id, {id:ref.id, pays:{}, gotAt:0, ...data}); render(); setStatus(t('ciAdded',{name}));
    return change('circle.add', {...here(), id:ref.id, name, note, ...(late ? {turn:at} : {}), ...(d.uid ? {uid:d.uid} : {})}, ops);
  }
  const m=items.get(d.id); if (!m) return;
  const args={}, data={}, nx={...m};
  if (name!==m.name) args.name=data.name=nx.name=name;
  if (note!==(m.note||'')) args.note=data.note=nx.note=note;
  if ((d.uid||null)!==(m.uid||null)){ args.uid=d.uid||null; data.uid=d.uid||removeField(); if (d.uid) nx.uid=d.uid; else delete nx.uid; }
  if (Object.keys(args).length){ items.set(d.id, nx); render(); change('circle.update', {...here(), id:d.id, ...args}, [{path:P('items/'+d.id), op:'update', data}]); }
  const order=circleNow().order;
  if (turn && order.findIndex(x=>x.id===d.id)!==turn-1) orderCircle(moveTurn(order, d.id, turn));
}
$('cirCancel').onclick=closeCircle;
$('cirSave').onclick=saveCircle;
$('cirLeave').onclick=()=>{ const m=cirDraft && items.get(cirDraft.id); closeCircle(); if (m) openLeave(m); };
$('cirReopen').onclick=()=>{ closeCircle(); startCircle(false); };
$('cirSheet').onclick=e=>{ if(e.target.id==='cirSheet') closeCircle(); };
$('cirDel').onclick=()=>{ const id=cirDraft&&cirDraft.id, C=circleNow(); closeCircle(); if (!id) return; if (C.started) dropJoined(C, id); else removeItem(id); };
// someone added by mistake after the start goes again, with their round
function dropJoined(C, id){
  if (!canEdit()) return viewOnly();
  if (C.order.some(m=>circlePaid(m, C.n))) return setStatus(t('ciAheadErr'), true);
  const ops=[{path:P('items/'+id), op:'delete'}]; items.delete(id); circleView.round=0;
  C.order.filter(m=>m.id!==id).forEach((m,k)=>{ if (m.turn!==k+1){ items.set(m.id, {...m, turn:k+1}); ops.push({path:P('items/'+m.id), op:'merge', data:{turn:k+1}}); } });
  render(); change('circle.remove', {...here(), id}, ops);
}
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && cirDraft) closeCircle(); });
// ---- split costs: "You get back 100 SAR", who owes what (with Settle), and the expenses ----
// The people sharing it (owner and editors) come from list.people. Each expense has who paid (paidBy, else who
// added it) and who shares it (forNames, else everyone); payments between people even out balances (see payText).
const peopleNow = () => ((peopleCache.get(owner+'/'+listId)||{}).people||[]);
function forPeople(uids){ const people=peopleNow(); return (uids||[]).map(u=>people.find(p=>p.uid===u)).filter(Boolean); }
const first = name => String(name||'').trim().split(/\s+/)[0] || '•';
const youOr = name => name===me ? t('sYou') : first(name);
// "You, Amr and Sara"
const andNames = a => a.length<2 ? (a[0]||'') : a.slice(0,-1).join(t('sComma'))+t('sAnd')+a[a.length-1];
function renderSplit(main, every, shown, S){
  const ro=!canEdit();
  const c=peopleCache.get(owner+'/'+listId);
  if (!c && !localOnly()) loadPeople().then(()=>{ if (isSplit()) render(); });
  const people=c ? c.people : [], n=people.length;
  const P=splitBudget(every, people), mine=P.rows.find(r=>r.name===me);
  // the answer to "do I owe or am I owed?"
  const hero=el('section','split-hero'); hero.id='splitHero'; hero.setAttribute('aria-live','polite');
  const bal=mine ? mine.balance : 0, big=el('div','sh-big');
  if (n<2){ big.textContent=t('sHeroTotal',{total:money(P.total)}); hero.classList.add('even'); }
  else if (bal>0.004){ big.textContent=t('sYouGetBack',{amount:money(bal)}); hero.classList.add('get'); }
  else if (bal<-0.004){ big.textContent=t('sYouOwe',{amount:money(-bal)}); hero.classList.add('owe'); }
  else { big.textContent=t('sAllSquare'); hero.classList.add('even'); }
  hero.appendChild(big);
  if (n>1) hero.appendChild(el('div','sh-sub',t('sHeroSub',{total:money(P.total), share:money(mine?mine.share:0)})));
  leftOutLine(hero, every.filter(e=>!isPayment(e)), ro);
  // nothing added yet: no totals to show
  if (every.length) main.appendChild(hero);
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
    if (!shown.length){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e); return; }
  }
  // nobody to split with yet: say how to add them
  if (c && n<2 && !itemQuery){
    const h=el('div','bx-card split-hint'); h.id='splitHint';
    h.append(el('b',null,t('sAloneTitle')), el('p',null,t(owner===uid ? 'sAloneText' : 'sAloneTextShared')));
    if (owner===uid){ const b=el('button','btn btn-primary',t('sAloneShare')); b.type='button'; b.id='splitShareBtn'; b.onclick=openSharing; h.appendChild(b); }
    main.appendChild(h);
  }
  if (n>1 && every.length && !itemQuery) main.appendChild(splitWhoCard(P, people, ro));
  if (!shown.length){
    const e=el('div','empty'); e.innerHTML='<b>🤝</b>'; e.appendChild(document.createTextNode(t(ro?'emptySplitRo':'emptySplit'))); main.appendChild(e);
  } else {
    const g=el('section','bx-card split-exps'); g.id='splitExpenses';
    const gh=el('div','se-head'); gh.append(el('b',null,t('sExpenses'))); const tot=el('span',null,money(P.total)); tot.dir='ltr'; gh.appendChild(tot); g.appendChild(gh);
    const all=P.rows.length || 1;
    for (const it of sortEntries(shown)) g.appendChild(splitRow(it, all, ro));
    main.appendChild(g);
  }
  if (!itemQuery && every.length){
    const foot=el('div','split-foot');
    const xb=el('button','link-btn','⬇️ '+t('exportExcel')); xb.type='button'; xb.id='exportBtn'; xb.onclick=exportBudget; foot.appendChild(xb);
    if (!ro && !budgetConfirm){ const b=el('button','link-btn',t('sNewSplitLink')); b.type='button'; b.id='newMonthBtn'; b.onclick=()=>{ budgetConfirm=true; render(); const y=$('newMonthYes'); if(y) y.focus(); }; foot.appendChild(b); }
    main.appendChild(foot);
    // a new split: these move to History and everyone starts from 0
    if (!ro && budgetConfirm){
      const cf=el('div','confirm budget-confirm'); cf.appendChild(el('div',null,t('sNewSplitConfirm',{n:every.length})));
      const r=el('div','row2');
      const no=el('button','btn',t('cancel')); no.type='button'; no.onclick=()=>{ budgetConfirm=false; render(); };
      const yes=el('button','btn btn-primary',t('sNewSplitYes')); yes.type='button'; yes.id='newMonthYes'; yes.onclick=()=>startNewMonth();
      r.append(no,yes); cf.appendChild(r); main.appendChild(cf);
    }
  }
  if (!ro && mode!=='trips'){ const f=el('button','split-fab','+ '+t('sAddExpense')); f.type='button'; f.id='addExpenseBtn'; f.onclick=()=>openExpense(null); main.appendChild(f); }
}
// "Who owes what": every payment still needed, from my side where I'm in it, with Settle; the rest are square
function splitWhoCard(P, people, ro){
  const sec=el('section','bx-card split-who'); sec.id='splitWho';
  sec.appendChild(el('h4',null,t('sWhoOwes')));
  const uidOf=name=>(people.find(p=>p.name===name)||{}).uid, inMove=new Set();
  const row=(who, line, cls, act)=>{
    const r=el('div','sw-row'); const av=el('span','sw-av',String(who).trim().split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase()); av.style.background=avatarColor(who);
    const tx=el('div','sw-tx'); tx.append(el('b',null,who), el('span','sw-line '+cls,line));
    r.append(av, tx); if (act) r.appendChild(act); sec.appendChild(r);
  };
  for (const m of P.moves){
    inMove.add(m.from); inMove.add(m.to);
    const amount=money(m.amount), f=uidOf(m.from), to=uidOf(m.to);
    const b = !ro && f && to ? (()=>{ const x=el('button','sw-settle',t('sSettleBtn')); x.type='button'; x.onclick=()=>openPay({from:f, to, amount:m.amount, settle:true}); return x; })() : null;
    if (m.to===me) row(m.from, t('sOwesYou',{amount}), 'owe', b);
    else if (m.from===me) row(m.to, t('sYouOweThem',{amount}), 'owe', b);
    else row(m.from, t('sOwesOther',{to:first(m.to), amount}), 'owe', b);
  }
  for (const r of P.rows) if (r.name!==me && !inMove.has(r.name)) row(r.name, '✓ '+t('sSquare'), 'even', null);
  if (!P.moves.length) sec.appendChild(el('p','sw-done','✓ '+t('sEveryoneSquare')));
  if (!ro){ const b=el('button','link-btn sw-other','💸 '+t('payRecord')); b.type='button'; b.id='payBtn'; b.onclick=()=>openPay({}); sec.appendChild(b); }
  return sec;
}
// one expense: "Dinner · You paid · You and Sara · your share 60", or a payment "Sara paid you back"
function splitRow(it, all, ro){
  const pay=isPayment(it), row=el('div','sx-row'+(pay?' sx-pay':'')+(it.excluded?' excluded':''));
  const ic=el('span','sx-ic', pay ? '💸' : catOf(ecat(it)).e);
  const body=el('div','sx-body');
  if (pay){ body.appendChild(el('b',null,payText(it))); if (it.note) body.appendChild(el('span','sx-desc',it.note)); }
  else {
    body.appendChild(el('b',null,it.name));
    const payer=it.paidBy||it.addedBy||'', fn=Array.isArray(it.forNames)&&it.forNames.length ? it.forNames : null;
    const parts=[payer===me || (it.paidByUid && it.paidByUid===uid) ? t('sYouPaid') : t('sNamePaid',{name:first(payer)})];
    parts.push(fn ? andNames(fn.map(youOr)) : t('sSplitWays',{n:all}));
    const mineIn = fn ? fn.includes(me) : true;
    if (mineIn && !it.excluded) parts.push(t('sYourPart',{amount:money(Math.round((+it.amount||0)/(fn?fn.length:all)*100)/100)}));
    if (it.excluded) parts.push(t('bLeftOutTag'));
    body.appendChild(el('span','sx-desc',parts.join(' · ')));
    if (it.note) body.appendChild(el('span','sx-desc sx-note',it.note));
  }
  const amt=el('b','sx-amt',money(Math.abs(+it.amount||0))); amt.dir='ltr';
  row.append(ic, body, amt);
  if (!ro){ row.tabIndex=0; row.setAttribute('role','button'); row.onclick=()=>openEdit(it.id); row.onkeydown=e=>{ if(e.key==='Enter') openEdit(it.id); }; }
  return row;
}
// ---- the "Add expense" form: what for, how much, who paid, split between (with each person's part) ----
let expDraft=null;   // {id (when changing one), paid: uid, for: [uid] (everyone when all are in)}
function openExpense(it){
  if (!canEdit()) return viewOnly();
  const people=peopleNow();
  const paid = it ? (it.paidByUid || (people.find(p=>p.name===(it.paidBy||it.addedBy))||{}).uid || uid) : uid;
  const fu = it && Array.isArray(it.forUids) && it.forUids.length ? [...it.forUids] : null;
  expDraft={id:it?it.id:null, paid, for:fu};
  $('expTitle').textContent=t(it?'sEditExpense':'sAddExpense'); $('expSave').textContent=t(it?'save':'sAddExpense');
  $('expName').value=it?it.name:''; $('expAmount').value=it?amountIn(it.amount):'';
  $('expCur').textContent=((curList()||{}).currency||'').trim();
  $('expDel').classList.toggle('hidden', !it);
  renderExpense(); $('expSheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (expDraft) renderExpense(); });
  if (!it) focusFirst('expName', 50);
}
function renderExpense(){
  if (!expDraft) return;
  const people=peopleNow(), order=[...people.filter(p=>p.uid===uid), ...people.filter(p=>p.uid!==uid)];
  $('expPeople').classList.toggle('hidden', people.length<2);
  const paid=$('expPaid'); paid.innerHTML='';
  for (const x of order){
    const on=expDraft.paid===x.uid, b=el('button','chip'+(on?' on':''), x.uid===uid ? t('sYou') : x.name||'•'); b.type='button'; b.dataset.uid=x.uid; b.setAttribute('aria-pressed',String(on));
    b.onclick=()=>{ expDraft.paid=x.uid; renderExpense(); }; paid.appendChild(b);
  }
  const box=$('expFor'); box.innerHTML='';
  const ins=expDraft.for ? order.filter(x=>expDraft.for.includes(x.uid)) : order, a=parseAmount($('expAmount').value);
  const part = a!==null && ins.length ? money(Math.round(a/ins.length*100)/100) : '';
  for (const x of order){
    const on=ins.includes(x);
    const b=el('button','ef-row'+(on?' on':'')); b.type='button'; b.dataset.uid=x.uid; b.setAttribute('role','checkbox'); b.setAttribute('aria-checked',String(on));
    const part_=el('span','ef-part', on ? part : '—'); part_.dir='ltr';
    b.append(el('span','ef-box', on?'✓':''), el('span','ef-name', x.uid===uid ? t('sYou') : x.name||'•'), part_);
    b.onclick=()=>{
      let next=ins.map(p=>p.uid); next = on ? next.filter(u=>u!==x.uid) : [...next, x.uid];
      if (!next.length) return setStatus(t('sNeedOne'), true);
      expDraft.for = order.every(p=>next.includes(p.uid)) ? null : next; renderExpense();
    };
    box.appendChild(b);
  }
}
$('expAmount').addEventListener('input', renderExpense);
function closeExpense(){ expDraft=null; $('expSheet').classList.add('hidden'); }
function saveExpense(){
  if (!expDraft) return closeExpense();
  const name=$('expName').value.trim().slice(0,120), amount=parseAmount($('expAmount').value);
  if (!name){ $('expName').focus(); return setStatus(t('sNeedName'), true); }
  if (amount===null){ $('expAmount').focus(); return setStatus(t('badAmount'), true); }
  const d=expDraft; closeExpense();
  const forUids = d.for ? forPeople(d.for).map(p=>p.uid) : null;
  if (!d.id) return addEntry(name, amount, {paid:d.paid, forUids});
  const it=items.get(d.id); if (!it) return;
  const p=peopleNow().find(x=>x.uid===d.paid), paidUid = d.paid===uid && (it.addedBy===me) && !it.paidByUid ? null : d.paid;
  const fs = forUids ? forPeople(forUids) : null;
  const args={...here(), id:d.id, name, amount}, data={name, amount};
  const nx={...it, name, amount};
  if ((paidUid||null)!==(it.paidByUid||null)){ args.paidBy=paidUid; data.paidBy=paidUid&&p?p.name:removeField(); data.paidByUid=paidUid||removeField(); nx.paidBy=paidUid&&p?p.name:''; nx.paidByUid=paidUid; }
  if ((fs?fs.map(x=>x.uid).join(','):'')!==(it.forUids||[]).join(',')){
    args.forUids=fs?fs.map(x=>x.uid):null; data.forUids=fs?fs.map(x=>x.uid):removeField(); data.forNames=fs?fs.map(x=>x.name):removeField();
    if (fs){ nx.forUids=fs.map(x=>x.uid); nx.forNames=fs.map(x=>x.name); } else { delete nx.forUids; delete nx.forNames; }
  }
  items.set(d.id, nx); render();
  if (!localOnly()) change('entry.update', args, [{path:P('items/'+d.id), op:'update', data}]);
}
$('expCancel').onclick=closeExpense;
$('expSave').onclick=saveExpense;
$('expSheet').onclick=e=>{ if(e.target.id==='expSheet') closeExpense(); };
$('expDel').onclick=()=>{ const id=expDraft&&expDraft.id; closeExpense(); if (id) removeItem(id); };
// ---- budgets and split costs: show only one category, and amounts left out of the totals ----
// The category filter is each person's own view (nothing is saved) and goes back to All when another list opens.
let catFilterAt='', catFilterId=null;
const catFilter = () => catFilterAt===owner+'/'+listId ? catFilterId : null;
function setCatFilter(c){
  catFilterAt=owner+'/'+listId; catFilterId=c||null; render();
  if (c){ const h=$('entriesHead'); if (h) h.scrollIntoView({block:'center', behavior:'smooth'}); }
}
// chips above the amounts: All, then each category that has amounts
function catFilterChips(every){
  const have=new Set(every.filter(e=>!isPayment(e)).map(ecat)), f=catFilter();
  if (have.size<2 && !f) return null;
  const box=el('div','chips cat-filter'); box.id='catFilter'; box.setAttribute('role','group'); box.setAttribute('aria-label',t('bFilterLabel'));
  const chip=(id,label)=>{ const on=(f||null)===id, b=el('button','chip'+(on?' on':''),label); b.type='button'; b.dataset.cat=id||''; b.setAttribute('aria-pressed',String(on)); b.onclick=()=>setCatFilter(on?null:id); box.appendChild(b); };
  chip(null, t('bFilterAll'));
  for (const c of curCats()) if (have.has(c.id)) chip(c.id, c.e+' '+catLabel(c));
  return box;
}
// the list of amounts, only the picked category's when one is picked (with what it adds up to)
function entriesGroup(main, every, shown, icon){
  let f=itemQuery ? null : catFilter();
  if (f && !every.some(e=>!isPayment(e) && ecat(e)===f)){ catFilterId=null; f=null; }
  if (!itemQuery){ const ch=catFilterChips(every); if (ch) main.appendChild(ch); }
  const list = f ? shown.filter(e=>!isPayment(e) && ecat(e)===f) : shown;
  const g=el('div','group'+(f?' filtered':''));
  const gh=el('div','gh', f ? catOf(f).e+' '+catLabel(catOf(f)) : icon+' '+t('tabEntries')); gh.id='entriesHead';
  let n=entriesCount(list.length);
  if (f){ const sum=list.filter(counted).reduce((s,e)=>s+Math.round((+e.amount||0)*100),0)/100; n+=' · '+money(sum); }
  const ns=el('span','n',n); ns.dir='auto'; gh.appendChild(ns);
  if (f){ const x=el('button','gh-clear',t('bFilterShowAll')); x.type='button'; x.id='catFilterClear'; x.onclick=()=>setCatFilter(null); gh.appendChild(x); }
  g.appendChild(gh);
  for (const it of sortEntries(list)) g.appendChild(entryRow(it));
  main.appendChild(g);
}
// "2 amounts left out (350 SAR) · Count them again" under the totals
function leftOutLine(card, every, ro){
  const out=every.filter(e=>!counted(e)); if (!out.length) return;
  const sum=out.reduce((s,e)=>s+Math.round((+e.amount||0)*100),0)/100;
  const lo=el('div','bc-out'); lo.id='budgetLeftOut';
  const tx=el('span',null,'🚫 '+t('bLeftOut',{n:entriesCount(out.length)})+' '); const b_=el('b',null,money(sum)); b_.dir='ltr'; tx.appendChild(b_);
  lo.appendChild(tx);
  if (!ro){ const b=el('button','bc-count',t('bCountAll')); b.type='button'; b.id='countAllBtn'; b.onclick=()=>countAgain(out); lo.appendChild(b); }
  card.appendChild(lo);
}
// one amount in or out of the totals, straight from its row
function setCounted(id, on){
  if (!canEdit()) return viewOnly();
  const it=items.get(id); if (!it || on===!it.excluded) return;
  const nx={...it}; if (on) delete nx.excluded; else nx.excluded=true; items.set(id, nx);
  render(); setStatus(t(on?'bCountedDone':'bLeftOutDone',{name:it.name}));
  if (!localOnly()) change('entry.update', {...here(), id, excluded:!on}, [{path:P('items/'+id), op:'update', data:{excluded: on ? removeField() : true}}]);
}
function countAgain(out){
  if (!canEdit()) return viewOnly();
  for (const e of out){
    const it=items.get(e.id); if (!it) continue;
    const nx={...it}; delete nx.excluded; items.set(e.id, nx);
    if (!localOnly()) change('entry.update', {...here(), id:e.id, excluded:false}, [{path:P('items/'+e.id), op:'update', data:{excluded:removeField()}}]);
  }
  render(); setStatus(t('bCountedAll'));
}
// ---- budget extras: spending by category (donut), who paid what, export to Excel ----
const dark = () => window.TickwiseThemes && window.TickwiseThemes.isDark ? window.TickwiseThemes.isDark() : matchMedia('(prefers-color-scheme: dark)').matches;
const catColor_ = id => (BUDGET_COLORS[id]||BUDGET_COLORS.other)[dark()?1:0];
function budgetCatsCard(entries){
  const parts=spendByCat(entries, curType()); if (!parts.length) return null;
  const f=catFilter();
  const total=parts.reduce((s,p)=>s+p.amount,0);
  const sec=el('section','bx-card cat-card'); sec.id='budgetCats';
  sec.appendChild(el('h4',null,t('bByCat')));
  const wrap=el('div','donut-wrap');
  // a donut: one slice per category, a thin gap between slices, the total in the middle
  const R=54, W=18, C=2*Math.PI*R, gap = parts.length>1 ? 2 : 0;
  const NS='http://www.w3.org/2000/svg', svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox','0 0 140 140'); svg.setAttribute('class','donut'); svg.setAttribute('role','img');
  svg.setAttribute('aria-label', t('bByCat')+': '+parts.map(p=>catLabel(catOf(p.cat))+' '+p.pct+'%').join(', '));
  let at=0;
  for (const p of parts){
    const len=p.amount/total*C, seg=document.createElementNS(NS,'circle');
    seg.setAttribute('cx','70'); seg.setAttribute('cy','70'); seg.setAttribute('r',String(R));
    seg.setAttribute('fill','none'); seg.setAttribute('stroke', catColor_(p.cat)); seg.setAttribute('stroke-width',String(W));
    seg.setAttribute('stroke-dasharray', Math.max(0.5,len-gap)+' '+(C-Math.max(0.5,len-gap)));
    seg.setAttribute('stroke-dashoffset', String(-at)); seg.setAttribute('transform','rotate(-90 70 70)');
    seg.dataset.cat=p.cat; if (f && f!==p.cat) seg.setAttribute('opacity','0.25');
    // tap a slice to see only that category (tap it again for all)
    seg.setAttribute('class','donut-seg'+(f===p.cat?' on':''));
    const tt=document.createElementNS(NS,'title'); tt.textContent=catLabel(catOf(p.cat))+': '+money(p.amount)+' ('+p.pct+'%)'; seg.appendChild(tt);
    svg.appendChild(seg); at+=len;
  }
  // the total in the middle: the amount and the currency on two lines, smaller when long, so it stays inside the ring
  const cur=((curList()||{}).currency||'').trim(), amt=fmtAmount(total, numLocale, '');
  const mid=el('div','donut-mid'+(amt.length>8?' long':'')); mid.append(el('small',null,t('bTotal')), el('b',null,amt)); mid.lastChild.dir='ltr';
  if (cur) mid.appendChild(el('small','dm-cur',cur));
  // tap anywhere on the ring to see only that slice's category (tap it again for all). Worked out from the angle
  // of the tap, so thin slices and phones (which can miss the thin painted stroke) work too.
  svg.addEventListener('click', e=>{
    const r=svg.getBoundingClientRect(), x=e.clientX-(r.left+r.width/2), y=e.clientY-(r.top+r.height/2);
    const d=Math.hypot(x,y)/(r.width/140); if (d<R-W/2-8 || d>R+W/2+8) return;
    let turn=(Math.atan2(y,x)/(2*Math.PI)+0.25+1)%1, acc=0;
    for (const p of parts){ acc+=p.amount/total; if (turn<=acc+1e-9){ setCatFilter(f===p.cat?null:p.cat); return; } }
  });
  const dw=el('div','donut-box'); dw.append(svg, mid); wrap.appendChild(dw);
  // the legend doubles as the table of numbers
  const lg=el('div','cat-legend');
  for (const p of parts){
    // tap a category to see only its amounts (tap again for all)
    const on=f===p.cat, r=el('button','cl-row'+(on?' on':'')+(f&&!on?' dim':'')); r.type='button'; r.dataset.cat=p.cat; r.setAttribute('aria-pressed',String(on));
    r.onclick=()=>setCatFilter(on?null:p.cat);
    const sw=el('i','cl-sw'); sw.style.background=catColor_(p.cat);
    const a=el('b','cl-amt',money(p.amount)); a.dir='ltr';
    r.append(sw, el('span','cl-nm',catOf(p.cat).e+' '+catLabel(catOf(p.cat))), a, el('span','cl-pct',p.pct+'%'));
    lg.appendChild(r);
  }
  wrap.appendChild(lg); sec.appendChild(wrap);
  sec.appendChild(el('p','cl-hint',t('bFilterHint')));
  return sec;
}
// ---- split costs: a payment from one person to another ("Amr paid Sara 50") ----
// It evens out balances and is not counted as spending. Opened from "Record a payment", from "Mark as paid"
// beside a suggested payment (filled in), or by tapping a payment in the list (to change or delete it).
function payText(it){
  const from=it.paidBy||it.addedBy||'', to=it.paidTo||'';
  const fromMe = it.paidByUid ? it.paidByUid===uid : from===me, toMe = it.paidToUid ? it.paidToUid===uid : to===me;
  if (!from || !to) return it.name;
  return fromMe ? t('payYouTo',{to}) : toMe ? t('payToYou',{from}) : t('payName',{from, to});
}
let payDraft=null;   // {id (when changing one), from, to}
function openPay(o){
  if (!canEdit()) return viewOnly();
  const it=o.edit;
  payDraft = it ? {id:it.id, from:it.paidByUid||((forPeopleByName(it.paidBy||it.addedBy))||{}).uid||uid, to:it.paidToUid||((forPeopleByName(it.paidTo))||{}).uid||null}
           : {id:null, from:o.from||uid, to:o.to||null};
  $('payTitle').textContent=t(it?'payEditTitle':'payTitle');
  // Settle (from "Who owes what"): already filled in, so only the amount shows, with who pays whom in words
  const quick=!!o.settle, box=$('paySheet').querySelector('.box'); box.classList.toggle('quick', quick);
  $('payIntroP').textContent=t('payIntro'); $('paySave').textContent=t('paySave');
  if (quick){
    const fn=(peopleNow().find(p=>p.uid===o.from)||{}).name||'', tn=(peopleNow().find(p=>p.uid===o.to)||{}).name||'', amount=money(o.amount||0);
    $('payTitle').textContent = o.from===uid ? t('sSettleTitle',{name:first(tn)}) : o.to===uid ? t('sSettleTitle',{name:first(fn)}) : t('sSettleTitleOthers',{from:first(fn), to:first(tn)});
    $('payIntroP').textContent = o.from===uid ? t('sSettleYouOwe',{name:tn, amount}) : o.to===uid ? t('sSettleOwesYou',{name:fn, amount}) : t('sSettleOthers',{from:fn, to:tn, amount});
    $('paySave').textContent=t('sRecordPayment');
  }
  $('payAmount').value = it ? amountIn(it.amount) : o.amount ? amountIn(o.amount) : '';
  $('payNote').value = it ? (it.note||'') : '';
  $('payDel').classList.toggle('hidden', !it);
  $('payCur').textContent=((curList()||{}).currency||'').trim();
  renderPay(); $('paySheet').classList.remove('hidden');
  if (!localOnly()) loadPeople().then(()=>{ if (payDraft) renderPay(); });
  setTimeout(()=>{ if (!$('payAmount').value) $('payAmount').focus(); }, 50);
}
function forPeopleByName(name){ return ((peopleCache.get(owner+'/'+listId)||{}).people||[]).find(p=>p.name===name); }
function renderPay(){
  const people=((peopleCache.get(owner+'/'+listId)||{}).people||[]);
  const order=[...people.filter(p=>p.uid===uid), ...people.filter(p=>p.uid!==uid)];
  for (const [id, k] of [['payFrom','from'], ['payTo','to']]){
    const box=$(id); box.innerHTML='';
    for (const x of order){
      const on=payDraft[k]===x.uid, b=el('button','chip'+(on?' on':''), x.uid===uid ? t('me') : (x.name||'•')); b.type='button'; b.dataset.uid=x.uid; b.setAttribute('aria-pressed',String(on));
      b.onclick=()=>{ payDraft[k]=x.uid; if (k==='from' && payDraft.to===x.uid) payDraft.to=null; if (k==='to' && payDraft.from===x.uid) payDraft.from=null; renderPay(); };
      box.appendChild(b);
    }
  }
  renderPaySummary();
}
// "You pay Amira 43.33 SAR" under the amount, once both people and the amount are filled in
function renderPaySummary(){
  const box=$('paySummary'); if (!payDraft) return;
  const people=((peopleCache.get(owner+'/'+listId)||{}).people||[]);
  const f=people.find(p=>p.uid===payDraft.from), to=people.find(p=>p.uid===payDraft.to), a=parseAmount($('payAmount').value);
  if (!f || !to || a===null || a<=0){ box.classList.add('hidden'); return; }
  const amount=money(a);
  box.textContent = f.uid===uid ? t('bYouPay',{to:to.name, amount}) : to.uid===uid ? t('bPaysYou',{from:f.name, amount}) : t('bPays',{from:f.name, to:to.name, amount});
  box.classList.remove('hidden');
}
$('payAmount').addEventListener('input', renderPaySummary);
function closePay(){ payDraft=null; $('paySheet').classList.add('hidden'); }
function savePay(){
  if (!payDraft) return closePay();
  const amount=parseAmount($('payAmount').value), note=$('payNote').value.trim().slice(0,120);
  if (amount===null || amount<=0){ setStatus(t('badAmount'), true); $('payAmount').focus(); return; }
  if (!payDraft.from || !payDraft.to || payDraft.from===payDraft.to) return setStatus(t('paySame'), true);
  const people=((peopleCache.get(owner+'/'+listId)||{}).people||[]);
  const f=people.find(p=>p.uid===payDraft.from), to=people.find(p=>p.uid===payDraft.to);
  if (!f || !to) return setStatus(t('paySame'), true);
  // the stored name reads well in History, notifications and search
  const name=t('payName',{from:f.name, to:to.name}).slice(0,120);
  const id=payDraft.id; closePay();
  if (id){
    const it=items.get(id); if (!it) return;
    const nx={...it, name, amount, note, paidBy:f.name, paidByUid:f.uid, paidTo:to.name, paidToUid:to.uid};
    items.set(id, nx); render();
    if (!localOnly()) change('entry.update', {...here(), id, name, amount, note, paidBy:f.uid, paidTo:to.uid}, [{path:P('items/'+id), op:'update', data:{name, amount, note, paidBy:f.name, paidByUid:f.uid, paidTo:to.name, paidToUid:to.uid}}]);
  } else {
    const data={name, amount, note, qty:1, cat:'other', done:false, addedBy:me||null, doneBy:null, createdAt:Date.now(), pay:true, paidTo:to.name, paidToUid:to.uid};
    if (f.uid!==uid){ data.paidBy=f.name; data.paidByUid=f.uid; }
    const args={name, amount, note, cat:'other', pay:true, paidTo:to.uid, ...(f.uid!==uid ? {paidBy:f.uid} : {})};
    if (localOnly()){ const lid='l'+Date.now(); items.set(lid,{id:lid,...data}); render(); }
    else { const ref=db.collection('items').doc(); items.set(ref.id,{id:ref.id,...data}); render(); change('entry.add', {...here(), ...args, id:ref.id}, [{path:P('items/'+ref.id), op:'set', data}]); }
  }
  setStatus(t('payDone',{what:payText({paidBy:f.name, paidByUid:f.uid, paidTo:to.name, paidToUid:to.uid, name}), amount:money(amount)}));
}
$('payCancel').onclick=closePay;
$('paySave').onclick=savePay;
$('paySheet').onclick=e=>{ if(e.target.id==='paySheet') closePay(); };
$('payAmount').onkeydown=e=>{ if (e.key==='Enter') savePay(); };
$('payDel').onclick=()=>{ const id=payDraft&&payDraft.id; closePay(); if (id) removeItem(id); };
// the budget as an Excel file: this month's entries, and every past month in a second sheet
function exportBudget(){
  const l=curList()||{}, cur=(l.currency||'').trim(), amt=t('amount')+(cur?' ('+cur+')':'');
  const head=[t('xDate'), t('xItem'), t('section'), t('xPaidBy'), amt, t('note')];
  const label=i=>isPayment(i) ? t('payCat') : catLabel(catOf(ecat(i)));
  const now=[...items.values()].sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  // an amount left out of the totals says so in its note column
  const xnote=i=>[i.excluded?t('bLeftOutTag'):'', Array.isArray(i.forNames)&&i.forNames.length ? t('forShort',{names:i.forNames.join(', ')}) : '', i.note||''].filter(Boolean).join(' · ');
  const rows=[head, ...now.map(i=>[i.createdAt?new Date(i.createdAt):'', i.name, label(i), i.paidBy||i.addedBy||'', i.amount, xnote(i)])];
  const total=now.filter(spending).reduce((s,i)=>s+(+i.amount||0),0);
  rows.push(['', {v:t('bTotal'), bold:true}, '', '', {v:Math.round(total*100)/100, bold:true}, '']);
  if (l.limit) rows.push(['', t('bLimit'), '', '', l.limit, '']);
  const sheets=[{name:t(isSplit() ? 'xNow' : 'xThisMonth'), rows, widths:[14,28,18,16,14,28], rtl:isAr}];
  const ps=trips.filter(p=>p.period);
  if (ps.length){
    const hr=[[t('xMonth'), t('xDate'), t('xItem'), t('section'), t('xPaidBy'), amt, t('note')]];
    for (const p of ps){
      const m=(p.from && dayKey(p.from)!==dayKey(p.at) ? fmtShortDate(p.from)+' – ' : '')+fmtShortDate(p.at);
      for (const i of p.items.slice().sort((a,b)=>(a.at||0)-(b.at||0))) hr.push([m, i.at?new Date(i.at):'', i.name, label(i), i.paidBy||i.by||'', i.amount, xnote(i)]);
      hr.push([m, '', {v:t('bTotal'), bold:true}, '', '', {v:p.total, bold:true}, '']);
    }
    sheets.push({name:t('xHistory'), rows:hr, widths:[20,14,28,18,16,14,28], rtl:isAr});
  }
  // "Paid by" is for split costs only: a budget's file leaves that column out
  if (!isSplit()) for (const sh of sheets){ const k=sh.rows===rows ? 3 : 4; sh.rows=sh.rows.map(r=>r.filter((_,j)=>j!==k)); sh.widths=sh.widths.filter((_,j)=>j!==k); }
  const blob=new Blob([makeXlsx(sheets)], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
  a.download=(l.name||'Budget').replace(/[\\/:*?"<>|]/g,' ').trim()+' '+dayKey(Date.now())+'.xlsx';
  document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  setStatus(t('exportDone'));
}
// History of a budget: each month that was closed, with its total (and limit), newest first
function renderPeriods(main){
  const ps=trips.filter(p=>p.period);
  const shownPs = itemQuery ? ps.map(p=>({...p, items:p.items.filter(itemMatches)})).filter(p=>p.items.length) : ps;
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shownPs.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
  }
  if (!shownPs.length){ const e=el('div','empty'); e.innerHTML=itemQuery?'<b>🔍</b>':'<b>🗓️</b>'; e.appendChild(document.createTextNode(t(itemQuery?'noMatches':'noPeriods'))); main.appendChild(e); return; }
  for (const p of shownPs.slice(0,60)){
    const card=document.createElement('details'); card.className='trip period'+(p.limit!==null && p.total>p.limit?' over':''); if (itemQuery) card.open=true;
    const sum=document.createElement('summary');
    const dt=el('div','date'); dt.appendChild(el('b',null,(p.from && dayKey(p.from)!==dayKey(p.at) ? fmtShortDate(p.from)+' – ' : '')+fmtShortDate(p.at)));
    dt.appendChild(el('span',null, entriesCount(p.items.length) + (p.closedBy ? t('by')+(p.closedBy===me?t('you'):p.closedBy) : '')));
    const tot=el('span','count', money(p.total)+(p.limit!==null?' / '+money(p.limit):'')); tot.dir='ltr';
    sum.append(dt, tot, el('span','chev','›'));
    card.appendChild(sum);
    const rows=el('div','rows');
    for (const i of p.items.slice().sort((a,b)=>(b.at||0)-(a.at||0))){
      const r=el('div','hrow'+(i.excluded?' excluded':''));
      const n=el('span','n', i.name);
      if (i.excluded){ n.append(' '); n.appendChild(el('span','x-tag',t('bLeftOutTag'))); }
      if (i.note){ n.appendChild(document.createElement('br')); n.appendChild(el('small',null,i.note)); }
      if (i.at){ n.appendChild(document.createElement('br')); n.appendChild(el('small',null,fmtShortDate(i.at)+(i.by?' · '+(i.by===me?t('you'):i.by):''))); }
      const a=el('b','amt',(i.amount<0?'+':'')+money(Math.abs(i.amount))); a.dir='ltr';
      r.append(n, a); rows.appendChild(r);
    }
    card.appendChild(rows);
    main.appendChild(card);
  }
}

// ---- notes: lists of type "notes" hold written notes instead of items ----
// Every save is a server action (note.create / note.save / note.restore / note.delete). The server keeps each
// version under notes/{id}/versions and logs who did what in meta/activity (the History tab of a notes list).
// Typing saves by itself after a short pause; offline, saves wait in the outbox like every other change.
let notes=new Map(), notesLoaded=false, notesSeen=false, activity=[], notesFor=null, noteEd=null;
const isNotes = () => hasList() && curType()==='notes';
const parsePhoto = p => p && typeof p==='object' && /^[\w-]{1,64}$/.test(String(p.id||'')) ? {id:String(p.id), thumb:String(p.thumb||''), by:String(p.by||''), at:+p.at||0} : null;
const parseNote = (id,v) => ({id, photos:(Array.isArray(v.photos)?v.photos:[]).map(parsePhoto).filter(Boolean).slice(0,6), title:String(v.title||'').slice(0,120), body:String(v.body||''), html:String(v.html||''), createdAt:+v.createdAt||0, createdBy:v.createdBy?String(v.createdBy):'',
  updatedAt:+v.updatedAt||0, updatedBy:v.updatedBy?String(v.updatedBy):'', rev:+v.rev||1, versions:+v.versions||0});
const whoName = n => n===me ? t('you') : n;
const when = ts => { const {day,time}=fmtDate(ts); return day+' '+time; };
function ensureNotes(){
  if (!isNotes() || !db || notesFor===curBase) return;
  notesFor=curBase; const o=owner, lid=listId;
  unsubs.push(db.collection('notes').listen(snap=>{
    if (o!==owner || lid!==listId) return;
    notes=new Map(snap.docs.map(d=>[d.id, parseNote(d.id, d.data()||{})]));
    notesSeen=true;
    if (!snap.metadata.fromCache) notesLoaded=true;
    noteArrived();
    render();
    if (pendingNote && pendingNote.owner===o && pendingNote.list===lid && notes.has(pendingNote.id) && !noteEd){ const id=pendingNote.id; pendingNote=null; openNote(id); }
  }, ()=>{ notesSeen=true; if (o===owner && lid===listId) render(); }));
  unsubs.push(db.doc('meta/activity').listen(snap=>{
    if (o!==owner || lid!==listId) return;
    const v = snap.exists ? snap.data() : null;
    activity = (v && Array.isArray(v.events)) ? v.events.filter(e=>e && e.kind).slice(0,100) : [];
    if (mode==='trips') render();
  }, ()=>{}));
}
// Note card footer: who last changed the note (avatar + name) and when, split by a hairline.
function noteByline(by, ts){
  const f=el('div','nm'), mine=by===me, w=whoName(by), name=w.charAt(0).toUpperCase()+w.slice(1);
  const av=el('span','nm-av',initialsOf(mine?me:by)); av.setAttribute('aria-hidden','true');
  if (!mine) av.style.background=avatarColor(by);
  const who=el('span','nm-who',name); who.dir='auto';
  const tm=el('time','nm-when',when(ts)); tm.dateTime=new Date(ts).toISOString();
  f.title=t('whoWhen',{name, when:when(ts)});
  f.append(av, who, tm);
  return f;
}
function renderNotes(){
  const ro=!canEdit(), all=sortNotes([...notes.values()]), shown=all.filter(n=>noteMatches(n, itemQuery));
  const waiting = !notesSeen && !all.length;   // the notebook hasn't arrived yet
  $('summary').textContent = waiting ? t('loading') : notesCount(all.length);
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom='calc(env(safe-area-inset-bottom) + 24px)';
  const main=$('main'); main.innerHTML=''; main.className='notes';
  if (ro) roNote(main);
  if (waiting && !itemQuery){ main.appendChild(loadingBlock(t('loadingNotes'))); return; }
  if (mode==='trips') return renderActivity(main);
  if (!ro && !itemQuery){ const b=el('button','new-note',t('newNote')); b.type='button'; b.id='newNoteBtn'; b.onclick=newNote; main.appendChild(b); }
  if (itemQuery){
    main.appendChild(el('div','label search-count', t('searchCount',{n:shown.length, q:itemQuery})));
    const oh=otherHitsEl(); if(oh) main.appendChild(oh);
    if (!shown.length){ const e=el('div','empty'); e.innerHTML='<b>🔍</b>'; e.appendChild(document.createTextNode(t('noMatches'))); main.appendChild(e); return; }
  }
  if (!all.length){ const e=el('div','empty'); e.innerHTML='<b>🗒️</b>'; e.appendChild(document.createTextNode(t(ro?'noNotesRo':'noNotes'))); main.appendChild(e); return; }
  const grid=el('div','note-grid');
  for (const n of shown){
    const c=el('button','note-card'); c.type='button'; c.dataset.note=n.id;
    const nt=el('div','nt', noteTitle(n) || t('untitled')); nt.dir='auto'; c.appendChild(nt);
    const sn=noteSnippet(n); if (sn){ const ns=el('div','ns', sn); ns.dir='auto'; c.appendChild(ns); }
    if (n.photos.length){ const pr=el('div','nc-photos'); for (const ph of n.photos.slice(0,3)){ const im=document.createElement('img'); im.src=thumbSrc(ph.thumb); im.alt=''; im.loading='lazy'; pr.appendChild(im); } if (n.photos.length>3) pr.appendChild(el('span','nc-more','+'+(n.photos.length-3))); c.appendChild(pr); }
    if (n.createdAt){ const cd=el('div','nc',t('createdShort',{date:fmtShortDate(n.createdAt)})); cd.title=fmtCreated(n.createdAt,'createdAt'); c.appendChild(cd); }
    if (n.updatedAt) c.appendChild(noteByline(n.updatedBy||n.createdBy||t('someone'), n.updatedAt));
    c.onclick=()=>openNote(n.id);
    grid.appendChild(c);
  }
  main.appendChild(grid);
}
function renderActivity(main){
  if (!activity.length){ const e=el('div','empty'); e.innerHTML='<b>🕘</b>'; e.appendChild(document.createTextNode(t('noActivity'))); main.appendChild(e); return; }
  const icon={created:'🆕', edited:'✏️', restored:'↩️', deleted:'🗑️'}, key={created:'actCreated', edited:'actEdited', restored:'actRestored', deleted:'actDeleted'};
  const shown = itemQuery ? activity.filter(e=>matches(String(e.title||''), itemQuery)) : activity;
  let day=null, g=null;
  for (const e of shown){
    const d=fmtDate(+e.at||0);
    if (d.day!==day){ day=d.day; main.appendChild(el('div','label',day)); g=el('div','group activity'); main.appendChild(g); }
    const r=el('div','act-row'+(notes.has(e.note) && e.kind!=='deleted'?' link':''));
    r.appendChild(el('span','ai',icon[e.kind]||'•'));
    const tx=el('div','at'); tx.appendChild(el('div',null,t(key[e.kind]||'actEdited',{title:String(e.title||'')||t('untitled')})));
    tx.appendChild(el('small',null,t('whoWhen',{name:whoName(String(e.by||t('someone'))), when:d.time})));
    r.appendChild(tx);
    if (notes.has(e.note) && e.kind!=='deleted'){ r.tabIndex=0; r.setAttribute('role','button'); r.onclick=()=>openNote(e.note, 'history'); r.onkeydown=k=>{ if(k.key==='Enter') openNote(e.note,'history'); }; }
    g.appendChild(r);
  }
}

// ---- the note editor ----
function newNote(){
  if (!canEdit()) return viewOnly();
  noteEd={id:doc(collection(curBase+'notes')).id, isNew:true, base:0, title:'', body:'', html:'', dirty:false, view:'edit', msg:'', state:'', versions:null};
  renderNoteSheet();
  // (unless the person already tapped into the note)
  setTimeout(()=>{ const i=$('nTitle'), sh=$('noteSheet'); if(i && !(sh && sh.contains(document.activeElement))) i.focus(); },120);
}
function openNote(id, view){
  const n=notes.get(id); if(!n) return;
  noteEd={id, isNew:false, base:n.rev, title:n.title, body:n.body, html:noteHtml(n), dirty:false, view:'edit', msg:'', state:'', versions:null};
  renderNoteSheet();
  if (view==='history') showVersions();
}
function closeNote(force){
  if (!noteEd) return;
  saveNote();
  // unsaved text with a missing or taken title: say so instead of losing it (unless we must leave)
  if (!force && noteEd.dirty && noteEd.state==='problem'){ if (noteEd.view!=='edit'){ noteEd.view='edit'; renderNoteSheet(); } const i=$('nTitle'); if(i) i.focus(); return; }
  if (noteEd.unV) noteEd.unV();
  clearTimeout(noteEd.timer); noteEd=null;
  const s=$('noteSheet'); if(s) s.remove();
 
  render();
}
function noteKeys(e){ if (e.key==='Escape' && noteEd){ if (noteEd.view!=='edit'){ noteEd.view = noteEd.view==='version' ? 'history' : 'edit'; renderNoteSheet(); } else closeNote(); } }
document.addEventListener('keydown', noteKeys);
// leaving the page or the app: send what was typed (it waits in the outbox if offline)
document.addEventListener('visibilitychange', ()=>{ if (document.visibilityState==='hidden') saveNote(); });
addEventListener('pagehide', ()=>saveNote());

function noteInput(){
  const E=noteEd; if(!E) return;
  E.title=$('nTitle').value; readNoteBody(E); E.dirty=true; E.state='saving'; setNoteState();
  clearTimeout(E.timer); E.timer=setTimeout(saveNote, 1200);
}
// the note's words and formatting, from the editor (v119: formatted text, see rich-text.js)
function readNoteBody(E){
  const ed=$('nBody'); if (!ed) return;
  E.html=cleanHtml(ed); E.body=htmlToText(ed);
  const blank=!E.body.trim() && !ed.querySelector('ul,ol'); if (blank) E.html='';
  ed.classList.toggle('blank', blank);
}
function setNoteState(){
  const s=$('nState'); if(!s || !noteEd) return;
  const st=noteEd.state;
  s.textContent = st==='saving' ? t('noteSaving') : st==='offline' ? t('noteOffline') : st==='saved' ? '✓ '+t('noteSaved') : st==='problem' ? t('noteNotSaved') : '';
  s.className='n-state'+(st==='offline'||st==='problem'?' warn':'');
  const pr=$('nProblem'); if (pr){ pr.textContent = st==='problem' ? (noteEd.problem||t('noteNeedsTitle')) : ''; pr.classList.toggle('hidden', st!=='problem'); }
}
// a note needs a title, and no two notes in a notebook share one (the server checks this too)
function noteTitleProblem(E){
  const title=E.title.trim();
  if (!title) return (E.body.trim() || !E.isNew) ? t('noteNeedsTitle') : '';
  const other=[...notes.values()].find(n=>n.id!==E.id && nameKey(n.title)===nameKey(title));
  return other ? t('dupNoteName',{name:title}) : '';
}
function saveNote(){
  const E=noteEd; if(!E || !E.dirty || !canEdit()) return;
  clearTimeout(E.timer);
  const problem=noteTitleProblem(E);
  if (problem || !E.title.trim()){ E.state='problem'; E.problem=problem; setNoteState(); return; }   // kept until the title is fixed
  if (E.body.length>20000 || E.html.length>HTML_MAX){ E.state='problem'; E.problem=t('noteTooLong'); setNoteState(); return; }
  E.dirty=false;
  const id=E.id, title=E.title.trim().slice(0,120), body=E.body, html=E.html, path=P('notes/'+id), now=Date.now();
  let call;
  if (E.isNew){
    E.isNew=false; E.base=1;
    const data={title, body, html, createdAt:now, createdBy:me||null, updatedAt:now, updatedBy:me||null, updatedByUid:uid, rev:1, versions:1};
    notes.set(id, parseNote(id, data));
    call = noteAct(E, 'note.create', {...here(), id, title, body, html}, [{path, op:'set', data}]);
  } else {
    const cur=notes.get(id);
    if (cur && cur.title===title && cur.body===body && cur.html===html){ E.state='saved'; setNoteState(); return; }
    const upd={title, body, html, updatedAt:now, updatedBy:me||null, updatedByUid:uid};
    if (cur) notes.set(id, {...cur, ...upd});
    call = noteAct(E, 'note.save', {...here(), id, title, body, html, base:E.base}, [{path, op:'update', data:upd}]);
  }
  const offlineTimer=setTimeout(()=>{ if (noteEd===E && E.state==='saving'){ E.state='offline'; setNoteState(); } }, 2500);
  call.then(r=>{
    clearTimeout(offlineTimer);
    if (noteEd!==E) return;
    if (r && r.rev && !E.dirty) E.base=r.rev;
    if (!E.dirty){ E.state = r ? 'saved' : ''; setNoteState(); }
    renderNoteMeta();
    if (r && r.conflict){ E.msg=t('noteConflict'); renderNoteSheet(); }
    if (E.view!=='edit' && E.versions) renderNoteSheet();
  });
}
// a note change; if the server refuses it, the open note says why (the list goes back to the server's copy)
function noteAct(E, name, args, ops){
  return serverAct(name, args, ops).catch(err=>{
    if (noteEd!==E){ handleWriteError(err); return null; }
    E.msg = err && err.code==='duplicate-name' ? t('dupNoteName',{name:args.title||E.title.trim()}) : err && err.code==='permission-denied' ? t('errPerm') : t('errSave');
    const n=notes.get(E.id);
    if (name==='note.create'){ E.isNew=true; E.base=0; } else if (n){ E.title=n.title; E.body=n.body; E.html=noteHtml(n); }
    E.dirty=false; E.state=''; renderNoteSheet();
    return null;
  });
}
// a new copy of the open note arrived (someone else saved, or the server confirmed ours)
function renderNotePhotos(){
  const E=noteEd, box=$('nPhotos'); if (!E || !box) return;
  const n=notes.get(E.id), list=n ? n.photos : [], ro=!canEdit();
  box.innerHTML='';
  for (const ph of list){
    const b=el('button','photo-thumb'); b.type='button'; b.dataset.photo=ph.id; b.setAttribute('aria-label', t('photoOf',{name:noteTitle(n)||t('untitled')}));
    const im=document.createElement('img'); im.src=thumbSrc(ph.thumb); im.alt=''; b.appendChild(im);
    b.onclick=()=>showPhoto({ path: photoPath(ph.id), thumb: ph.thumb, alt: noteTitle(n)||'', closeLabel: t('close'), removeLabel: t('photoRemove'), onRemove: ro ? null : ()=>removePhoto({note:E.id}, ph.id) });
    box.appendChild(b);
  }
  if (!ro && list.length<NOTE_PHOTOS_MAX){
    const add=el('button','photo-add', photoBusy ? t('photoAdding') : '📷 '+t('photoAdd')); add.type='button'; add.id='nPhotoAdd'; add.disabled=photoBusy;
    add.onclick=()=>{ if (!n){ saveNote(); return setStatus(t('photoNoteFirst'), true); } addPhoto({note:E.id}); };
    box.appendChild(add);
  }
  box.classList.toggle('hidden', !list.length && ro);
}
function noteArrived(){
  const E=noteEd; if(!E) return;
  renderNotePhotos();
  if (E.isNew) return;
  const n=notes.get(E.id);
  if (!n){ if (notesLoaded){ noteEd.dirty=false; closeNote(true); setStatus(t('noteGone'), true); } return; }
  const html=noteHtml(n);
  if (E.dirty || (n.title===E.title.trim() && n.body===E.body && html===E.html)) return;
  // not typing right now: show their text, keeping the cursor where it was
  E.title=n.title; E.body=n.body; E.html=html; E.base=n.rev;
  if (E.view==='edit'){
    const f=$('nTitle');
    if (f && f.value!==n.title){
      const focused=document.activeElement===f, a=f.selectionStart, b=f.selectionEnd, val=n.title;
      f.value=val; if (focused) try{ f.setSelectionRange(Math.min(a,val.length), Math.min(b,val.length)); }catch(e){}
    }
    const ed=$('nBody');
    if (ed && cleanHtml(ed)!==html){ const at=document.activeElement===ed ? getOffsets(ed) : null; ed.innerHTML=html; if (at) setOffsets(ed, at); ed.classList.toggle('blank', !n.body.trim() && !/<(ul|ol)/.test(html)); }
    renderNoteMeta();
  }
}
function renderNoteMeta(){
  const box=$('nMeta'); if(!box || !noteEd) return; box.innerHTML='';
  const n=notes.get(noteEd.id); if(!n) return;
  if (n.createdAt) box.appendChild(el('div',null,t('noteCreatedBy',{name:whoName(n.createdBy||t('someone')), when:when(n.createdAt)})));
  if (n.updatedAt && n.updatedAt!==n.createdAt) box.appendChild(el('div',null,t('noteEditedBy',{name:whoName(n.updatedBy||t('someone')), when:when(n.updatedAt)})));
}
function showVersions(){
  const E=noteEd; if(!E || E.isNew) return;
  saveNote();
  E.view='history';
  if (!E.unV) E.unV = listen(collection(P('notes/'+E.id+'/versions')), s=>{
    if (noteEd!==E) return;
    E.versions = sortVersions(s.docs.map(d=>{ const v=d.data()||{}; return {id:d.id, n:+v.n||0, title:String(v.title||''), body:String(v.body||''), html:String(v.html||''), by:String(v.by||''), at:+v.at||0, restored:v.restored?+v.restored:null}; }));
    if (E.view!=='edit') renderNoteSheet();
  }, ()=>{ if (noteEd===E){ E.versions=[]; renderNoteSheet(); } });
  renderNoteSheet();
}
function restoreVersion(v){
  const E=noteEd; if(!E || !canEdit()) return;
  saveNote();
  const now=Date.now(), upd={title:v.title, body:v.body, html:v.html||'', updatedAt:now, updatedBy:me||null, updatedByUid:uid};
  const cur=notes.get(E.id); if (cur) notes.set(E.id, {...cur, ...upd});
  E.title=v.title; E.body=v.body; E.html=noteHtml(v); E.view='edit'; E.msg=t('versionRestoredMsg',{n:v.n});
  noteAct(E, 'note.restore', {...here(), id:E.id, version:v.n}, [{path:P('notes/'+E.id), op:'update', data:upd}])
    .then(r=>{ if (r && r.rev && noteEd===E && !E.dirty) E.base=r.rev; });
  renderNoteSheet();
}
function deleteNote(){
  const E=noteEd; if(!E || !canEdit()) return;
  const id=E.id;
  E.dirty=false; if (E.unV) E.unV(); E.unV=null;
  if (!E.isNew){ notes.delete(id); change('note.delete', {...here(), id}, [{path:P('notes/'+id), op:'delete'}]); }
  noteEd=null; const s=$('noteSheet'); if(s) s.remove();
  render();
  if (!E.isNew) setStatus(t('noteDeleted'));
}
// Where things fixed to the bottom of the screen end. Not window.innerHeight: with the keyboard up, iPhone counts only the
// part of the screen that still has page in it, so near the end of a page innerHeight drops by the keyboard's height and
// grows back while scrolling up. That made the keyboard look closed: the tabs came back and the add bar jumped (v162).
let screenEdge=null;
function screenBottom(){
  if (!screenEdge){ screenEdge=el('div','screen-edge'); screenEdge.setAttribute('aria-hidden','true'); document.body.appendChild(screenEdge); }
  return screenEdge.getBoundingClientRect().bottom;
}
// With the keyboard up the note fills only what can be seen, so the formatting bar sits on the keyboard. The space around
// that part is padding, so the dimmed background still covers the whole screen (v180: it stopped partway on an iPad)
function fitNoteSheet(){
  const sh=$('noteSheet'), v=window.visualViewport; if (!sh || !v) return;
  const kb = screenBottom() - v.height > 120;
  sh.classList.toggle('kb', kb);
  sh.style.setProperty('--kb-top', kb ? v.offsetTop+'px' : '0px');
  sh.style.setProperty('--kb-bottom', kb ? Math.max(0, screenBottom()-v.offsetTop-v.height)+'px' : '0px');
}
if (window.visualViewport){ visualViewport.addEventListener('resize', fitNoteSheet); visualViewport.addEventListener('scroll', fitNoteSheet); }
// A new form puts the cursor in its first box a moment after it opens, unless someone is typing in another of its boxes by
// then: the first box used to take the cursor from it, and an amount typed quickly ended up in the name.
function focusFirst(id, ms){
  setTimeout(()=>{ const i=$(id), at=document.activeElement; if (i && !(at && at.matches('input,textarea,select') && i.closest('.sheet').contains(at))) i.focus(); }, ms);
}
// v180: every other pop-up does the same. An iPhone lays its keyboard over the page without making anything smaller, so the
// end of a form (its last boxes and Save) stayed under the keyboard, out of reach of any scrolling. While someone types in a
// pop-up it takes only the part of the screen that can be seen (styles.css html.kb-up), and scrolls inside that.
function fitSheets(e){
  const v=window.visualViewport, root=document.documentElement; if (!v) return;
  const at=document.activeElement, sheet=at && at.matches('input,textarea,select,[contenteditable]') ? at.closest('.sheet:not(.note-sheet)') : null;
  const up=!!sheet && screenBottom() - v.height*(v.scale||1) > 120, was=root.classList.contains('kb-up');
  root.classList.toggle('kb-up', up);
  if (!up){ root.style.removeProperty('--vtop'); root.style.removeProperty('--vh'); return; }
  root.style.setProperty('--vtop', v.offsetTop+'px'); root.style.setProperty('--vh', v.height+'px');
  // the box being typed in may have ended up outside the smaller form; while the person scrolls, leave the form alone
  if (was && e && e.type==='scroll') return;
  let box=at.parentElement; while (box && box!==sheet && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight>box.clientHeight+1)) box=box.parentElement;
  if (!box || box===sheet) return;
  const a=at.getBoundingClientRect(), b=box.getBoundingClientRect(), gap=16;
  if (a.bottom > b.bottom-gap) box.scrollTop += Math.min(a.bottom-b.bottom+gap, a.top-b.top-gap);
  else if (a.top < b.top+gap) box.scrollTop -= b.top+gap-a.top;
}
if (window.visualViewport){
  visualViewport.addEventListener('resize', fitSheets); visualViewport.addEventListener('scroll', fitSheets);
  document.addEventListener('focusin', ()=>setTimeout(fitSheets, 50)); document.addEventListener('focusout', ()=>setTimeout(fitSheets, 50));
}
function renderNoteSheet(){
  const E=noteEd; if(!E) return;
  const ro=!canEdit();
  let wrap=$('noteSheet');
  if (!wrap){ wrap=el('div','sheet note-sheet'); wrap.id='noteSheet'; document.body.appendChild(wrap); }
  wrap.innerHTML='';
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
  const head=el('div','n-head');
  const back=el('button','n-back', (isAr?'› ':'‹ ')+(E.view==='edit'?t('noteBack'):E.view==='history'?t('noteBack'):t('versionsTitle'))); back.type='button'; back.id='nBack';
  back.onclick=()=>{ if (E.view==='version'){ E.view='history'; renderNoteSheet(); } else if (E.view==='history'){ E.view='edit'; renderNoteSheet(); } else closeNote(); };
  if (E.view==='history') back.textContent=(isAr?'› ':'‹ ')+(noteTitle(E)||t('untitled'));
  head.appendChild(back);
  head.appendChild(el('span','grow'));
  if (E.view==='edit'){
    const st=el('span','n-state'); st.id='nState'; head.appendChild(st);
    if (!E.isNew){ const h=el('button','n-btn','🕘 '+t('noteHistory')); h.type='button'; h.id='nHist'; h.onclick=showVersions; head.appendChild(h); }
  }
  box.appendChild(head);
  if (E.msg){ const m=el('div','n-msg'); m.setAttribute('role','status'); m.textContent=E.msg; box.appendChild(m); E.msg=''; }

  if (E.view==='edit'){
    if (ro) box.appendChild(el('div','viewonly',t('viewOnlyNote')));
    const ti=document.createElement('input'); ti.id='nTitle'; ti.className='n-title'; ti.maxLength=120; ti.value=E.title; ti.placeholder=t('noteTitlePh'); ti.autocomplete='off'; ti.readOnly=ro; ti.dir='auto'; ti.setAttribute('aria-label',t('noteTitlePh'));
    ti.oninput=noteInput; ti.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); $('nBody').focus(); } };
    // v119: formatted text (rich-text.js); the toolbar stays just above the keyboard
    const ta=el('div','n-body rt-ed'); ta.id='nBody'; ta.innerHTML=E.html; ta.dir='auto'; ta.dataset.ph=t('noteBodyPh'); ta.setAttribute('aria-label',t('noteBodyPh')); ta.classList.toggle('blank', !E.body.trim() && !/<(ul|ol)/.test(E.html));
    const pr=el('div','n-problem hidden'); pr.id='nProblem'; pr.setAttribute('role','alert');
    box.append(ti, pr, ta);
    if (!ro){ const rt=richEditor(ta, {t, onChange:noteInput}); box.appendChild(rt.bar); }
    else ta.classList.add('ro');
    const phs=el('div','n-photos'); phs.id='nPhotos'; box.appendChild(phs);
    const meta=el('div','n-meta'); meta.id='nMeta'; box.appendChild(meta);
    if (!ro){
      if (E.confirm){
        const c=el('div','confirm'); c.appendChild(el('div',null,t('confirmDeleteNote')));
        const r=el('div','row2');
        const no=el('button','btn',t('cancel')); no.type='button'; no.onclick=()=>{ E.confirm=false; renderNoteSheet(); };
        const yes=el('button','btn btn-danger-solid',t('delete')); yes.type='button'; yes.id='nDelYes'; yes.onclick=deleteNote;
        r.append(no,yes); c.appendChild(r); box.appendChild(c);
      } else {
        const d=el('button','n-del',t('deleteNote')); d.type='button'; d.id='nDel';
        d.onclick=()=>{ if (E.isNew && !E.title.trim() && !E.body.trim()) return deleteNote(); E.confirm=true; renderNoteSheet(); };
        box.appendChild(d);
      }
    }
    wrap.appendChild(box);
    renderNoteMeta(); setNoteState(); renderNotePhotos(); fitNoteSheet();
    return;
  }

  if (E.view==='history'){
    box.appendChild(el('h3',null,t('versionsTitle')));
    box.appendChild(el('p','sub',t('versionsSub')));
    const vs=E.versions;
    if (!vs){ box.appendChild(loadingBlock(t('loadingVersions'))); }
    else if (!vs.length){ box.appendChild(el('div','empty',t('noVersions'))); }
    else {
      const g=el('div','group versions');
      vs.forEach((v,i)=>{
        const r=el('button','ver-row'); r.type='button'; r.dataset.version=String(v.n);
        const tx=el('div','vt');
        const h=el('b',null,t('versionN',{n:v.n})); if (i===0) h.appendChild(el('span','tag',t('versionCurrent')));
        tx.appendChild(h);
        tx.appendChild(el('small',null,t('whoWhen',{name:whoName(v.by||t('someone')), when:when(v.at)})));
        if (v.restored) tx.appendChild(el('small','vr',t('versionRestored',{n:v.restored})));
        r.appendChild(tx); r.appendChild(el('span','chev','›'));
        r.onclick=()=>{ E.view='version'; E.pick=v.n; E.showDiff=true; renderNoteSheet(); };
        g.appendChild(r);
      });
      box.appendChild(g);
    }
    wrap.appendChild(box); return;
  }

  // one version: what changed since the version before it, or its full text
  const vs=E.versions||[], i=vs.findIndex(v=>v.n===E.pick), v=vs[i];
  if (!v){ E.view='history'; return renderNoteSheet(); }
  const prev=vs[i+1];
  box.appendChild(el('h3',null,t('versionN',{n:v.n})));
  box.appendChild(el('p','sub',t('whoWhen',{name:whoName(v.by||t('someone')), when:when(v.at)}) + (v.restored ? ' · '+t('versionRestored',{n:v.restored}) : '')));
  const seg=el('div','seg ver-seg');
  for (const [on,lab] of [[true,t('showChanges')],[false,t('showText')]]){
    const b=el('button','seg-b'+(E.showDiff===on?' on':''),lab); b.type='button'; b.onclick=()=>{ E.showDiff=on; renderNoteSheet(); }; seg.appendChild(b);
  }
  box.appendChild(seg);
  const pane=el('div','ver-text'); pane.dir='auto';
  if (E.showDiff){
    if (!prev && v.n===1) pane.appendChild(el('div','ver-note',t('firstVersion')));
    if (prev && prev.title!==v.title){ const d=el('div','diff-title'); d.append(el('del',null,prev.title||t('untitled')), document.createTextNode(' → '), el('ins',null,v.title||t('untitled'))); pane.appendChild(d); }
    else pane.appendChild(el('div','diff-title',v.title||t('untitled')));
    const diff=lineDiff(prev?prev.body:'', v.body);
    if (prev && !diff.some(x=>x.t!=='same') && prev.title===v.title) pane.appendChild(el('div','ver-note',t(noteHtml(prev)!==noteHtml(v) ? 'fmtOnlyChanged' : 'noChanges')));
    for (const x of diff) pane.appendChild(el(x.t==='add'?'ins':x.t==='del'?'del':'div','dl', x.s||' '));
  } else {
    pane.appendChild(el('div','diff-title',v.title||t('untitled')));
    const vb=el('div','ver-body rt-ed ro'); vb.innerHTML=noteHtml(v); pane.appendChild(vb);
  }
  box.appendChild(pane);
  if (!ro && i!==0){ const rb=el('button','btn btn-primary ver-restore',t('restoreVersion')); rb.type='button'; rb.id='nRestore'; rb.onclick=()=>restoreVersion(v); box.appendChild(rb); }
  wrap.appendChild(box);
}

// ---- reading records ----
function mkDb(base){
  const wrapDoc = r => ({
    id: r.id,
    listen: (n, e) => listen(r, s => n({exists:s.exists(), data:()=>s.data(), metadata:s.metadata}), e)
  });
  return {
    doc: p => wrapDoc(doc(base + p)),
    collection: p => ({
      doc: id => wrapDoc(id ? doc(base + p, id) : doc(collection(base + p))),
      listen: (n, e) => listen(collection(base + p),
        s => n({docs: s.docs.map(d => ({id:d.id, data:()=>d.data()})), metadata:s.metadata}), e)
    })
  };
}
function store(k, v){ try{ if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }catch(e){ return null; } }

// ---- landing & registration ----
let authMode='register';
function setAuthMode(m){
  authMode=m;
  const reg = m==='register';
  $('aTitle').textContent = reg ? t('createAccount') : t('welcomeBack');
  $('aHint').textContent = reg ? t('takes30') : t('signInHint');
  $('nameWrap').classList.toggle('hidden', !reg);
  $('pass2Wrap').classList.toggle('hidden', !reg);
  $('termsWrap').classList.toggle('hidden', !reg);
  $('aPass').autocomplete = reg ? 'new-password' : 'current-password';
  $('aGo').textContent = reg ? t('register') : t('signIn');
  clearAuthAlert();
  const sw=$('aSwitch'); sw.innerHTML='';
  sw.append(reg ? t('alreadyReg') : t('newHere'));
  const b=el('button','linkbtn', reg ? t('signIn') : t('createAnAccount')); b.type='button';
  b.onclick=()=>setAuthMode(reg?'signin':'register'); sw.appendChild(b);
  if(!reg){
    sw.appendChild(document.createElement('br'));
    const f=el('button','linkbtn',t('forgot')); f.type='button'; f.style.marginTop='8px';
    f.onclick=async()=>{
      const email=$('aEmail').value.trim();
      if(!email){ authAlert(t('typeEmailFirst'), {fields:['aEmail']}); return; }
      clearAuthAlert();
      const idle=busyButton(f, t('sendingReset'));
      try{ await requestPasswordReset(email, lang); authAlert(t('resetSent'), {kind:'ok'}); }
      catch(e){ authError(e); }
      idle();
    };
    sw.appendChild(f);
  }
}
// The message box above the main button: a soft-coloured card with an icon (red for errors, green when done,
// a lock when the account is suspended). The fields it is about get a red outline; typing in any field clears it all.
const AUTH_FIELDS=['aName','aEmail','aPass','aPass2','aTerms'];
function clearAuthAlert(){
  const box=$('aErr'); box.className='auth-alert hidden'; box.textContent='';
  for(const id of AUTH_FIELDS){ $(id).classList.remove('bad'); $(id).removeAttribute('aria-invalid'); }
}
function authAlert(msg, {kind='err', fields=[], focus=true}={}){
  clearAuthAlert();
  const box=$('aErr');
  box.className='auth-alert '+kind;
  const icon=el('span','ic'); icon.setAttribute('aria-hidden','true');
  box.append(icon, el('span','msg',msg));
  void box.offsetWidth; box.classList.add('pop');   // replay the nudge when the same message shows again
  for(const id of fields){ $(id).classList.add('bad'); $(id).setAttribute('aria-invalid','true'); }
  if(focus && fields.length) try{ $(fields[0]).focus({preventScroll:true}); }catch(_){}
}
for(const id of AUTH_FIELDS) $(id).addEventListener(id==='aTerms'?'change':'input', ()=>{ if(!$('aErr').classList.contains('hidden')) clearAuthAlert(); });
// which fields a server error is about
function authFields(c){
  if(c.includes('email-already-in-use')||c.includes('invalid-email')||c.includes('user-not-found')) return ['aEmail'];
  if(c.includes('weak-password')) return ['aPass'];
  if(c.includes('invalid-credential')||c.includes('wrong-password')) return ['aEmail','aPass'];
  if(c.includes('terms-required')) return ['aTerms'];
  return [];
}
function authError(e){
  const c=(e&&e.code)||'';
  authAlert(authMsg(e), {kind: c.includes('user-disabled') ? 'err lock' : 'err', fields: authFields(c), focus:false});
}
function authMsg(e){
  const c=(e&&e.code)||'';
  if(c.includes('email-already-in-use')) return t('errInUse');
  if(c.includes('invalid-email')) return t('errEmail');
  if(c.includes('weak-password')) return t('errWeak');
  if(c.includes('user-disabled')) return t('errBanned');
  if(c.includes('invalid-credential')||c.includes('wrong-password')||c.includes('user-not-found')) return t('errCred');
  if(c.includes('too-many-requests')) return t('errMany');
  if(c.includes('network')) return t('errNet');
  if(c.includes('reset-unavailable')) return t('resetUnavailable');
  if(c.includes('terms-required')) return t('termsNeeded');
  return t('errGeneric');
}
// "I agree to the Terms of use and the Privacy note": both open the terms page in a new tab, so the form stays filled in
(function termsLabel(){
  const link = (key, hash) => { const a=el('a','',t(key)); a.href='terms/?lang='+lang+hash; a.target='_blank'; a.rel='noopener'; return a.outerHTML; };
  $('aTermsLbl').innerHTML = t('agreeTerms', { terms: link('termsLink',''), privacy: link('privacyLink','#privacy') });
})();
// invited: the email from an invite link (?invite=name@example.com), or '' when not invited
function showLanding(invited){
  $('inviteNote').classList.toggle('hidden', !invited);
  setAuthMode(store('listsRegistered') && !invited ? 'signin' : 'register');
  if (invited && !$('aEmail').value) $('aEmail').value = invited;
  $('auth').classList.remove('hidden');
}
$('landLang').onclick=()=>setLang(isAr?'en':'ar');
function syncSiteLang(){ try{ localStorage.setItem('siteLang', isAr?'ar':'en'); }catch(e){} }
$('heroSite').onclick=syncSiteLang;
// "Get started" opens the sign-up form, "I already have an account" the sign-in form
function openAuthForm(mode){ setAuthMode(mode); $('authForm').scrollIntoView({behavior:'smooth', block:'start'}); setTimeout(()=>{ const f=mode==='signin'?$('aEmail'):$('aName'); try{ f.focus({preventScroll:true}); }catch(_){} },450); }
$('heroCta').onclick=e=>{ e.preventDefault(); openAuthForm('register'); };
$('heroSignin').onclick=()=>openAuthForm('signin');
$('authForm').addEventListener('submit', async e=>{
  e.preventDefault();
  const name=$('aName').value.trim(), email=$('aEmail').value.trim(), pass=$('aPass').value;
  clearAuthAlert();
  if(authMode==='register' && !name){ authAlert(t('enterName'), {fields:['aName']}); return; }
  if(authMode==='register' && (name.match(/\p{L}/gu)||[]).length<3){ authAlert(t('nameShort'), {fields:['aName']}); return; }
  if(!email || !pass){ authAlert(t('enterEmailPass'), {fields:[!email&&'aEmail', !pass&&'aPass'].filter(Boolean)}); return; }
  if(authMode==='register' && pass!==$('aPass2').value){ authAlert(t($('aPass2').value?'passMismatch':'confirmPassNeeded'), {fields:['aPass2']}); return; }
  if(authMode==='register' && !$('aTerms').checked){ authAlert(t('termsNeeded'), {fields:['aTerms']}); return; }
  const idle=busyButton($('aGo'), t(authMode==='register' ? 'creatingAccount' : 'signingIn'));
  try{
    if(authMode==='register'){
      window._pendingName = name;   // set first: the account is made with this name and the sign-in is reported at once
      await register(email, pass);
    } else {
      await signIn(email, pass);
    }
    store('listsRegistered','1');
  }catch(err){ window._pendingName = null; authError(err); }
  idle();
});

// ---- people: own list + lists shared with me ----
let sharedLoaded=false, uid=null, myEmail='', owner=null, unsubs=[], sharedWithMe=[], myMembers={}, memberEmails={}, myAccess={}, myInvites={};
// what others share with me = their sharedWithMe docs + invites sent to my email before I had an account
let swDocs=[], invDocs=[], swLoaded=false, invLoaded=false, swCache=false, invCache=false, openInvite=false;
// several lists per person: 'main' lives at ulists/{owner}/, the rest at ulists/{owner}/lists/{id}/
// newAccount: signed up just now, so there is no main list (new accounts start with no lists or notebooks)
let reachTimer=0, newAccount=false, listId='main', lists=[], tripIds=[], curBase='', listsLoaded=false, mainInfo={name:'', emoji:'🛒', description:'', createdAt:0, deleted:false, unknown:true}, mainDateFixed=false;
const pendingLists = new Set();
const mainCustom = () => !!(mainInfo.name || mainInfo.emoji!=='🛒' || (mainInfo.type && mainInfo.type!=='shopping'));
const mainEntry = () => ({id:'main', name:mainInfo.name||t('mainList'), emoji:mainInfo.emoji||'🛒', description:mainInfo.description||'', type:mainInfo.type||'shopping', createdAt:mainInfo.createdAt||0, archived:!!mainInfo.archived, archivedAt:mainInfo.archivedAt||0});
// key createdAt: neutral wording for items, entries and notes (the Arabic createdOn agrees with "list")
const fmtCreated = (ts, key='createdOn') => { if(!ts) return ''; const d=new Date(ts); return t(key,{date:d.toLocaleDateString(dateLocale,{day:'numeric', month:'long', year:'numeric'}), time:d.toLocaleTimeString(dateLocale,{hour:'numeric', minute:'2-digit'})}); };
const curList = () => listId==='main' ? (mainCustom() ? mainEntry() : null) : (lists.find(l=>l.id===listId) || null);
// the main list can be deleted too; 'none' means the person has no lists at all.
// unknown: not yet heard whether this person has a main list, so it isn't shown (no "Main list" flash on sign-in)
const mainAlive = () => !mainInfo.deleted && !mainInfo.unknown;
const allLists = () => (mainAlive() ? [mainEntry()] : []).concat(lists);
// v94: archived ones are kept apart, under "Archived" in My pocket
const liveLists = () => allLists().filter(l=>!l.archived);
const archivedLists = () => allLists().filter(l=>l.archived);
const firstListId = () => { const a=liveLists().concat(archivedLists()); return a.length ? a[0].id : 'none'; };
const hasList = () => listId!=='none';
function ownerName(o){ if(o===uid) return t('myList'); const p=sharedWithMe.find(x=>x.uid===o); return p ? t('listOf',{name:p.name}) : t('list'); }
// v151: the people row is a toggle: Me, then the 2 people whose pockets were opened most recently (the open one always
// shows). With more people, "+N" opens a sheet with everyone and a search box, so 50 people never scroll sideways.
const SW_SHOWN=2;
function recentPockets(){ try{ const r=JSON.parse(store('pocketRecent')||'[]'); return Array.isArray(r) ? r : []; }catch(e){ return []; } }
function notePocketUse(o){ if (!o || o===uid) return; const r=recentPockets().filter(x=>x!==o); r.unshift(o); store('pocketRecent', JSON.stringify(r.slice(0,30))); }
const byPerson = (a,b) => (a.name||'').localeCompare(b.name||'', dateLocale);
// everyone who shares with me, most recently opened first, then A to Z
function pocketPeople(){
  const r=recentPockets(), rank=u=>{ const i=r.indexOf(u); return i<0 ? 1e9 : i; };
  return sharedWithMe.filter(sharesWithMe).map(p=>({uid:p.uid, name:p.name})).sort((a,b)=>rank(a.uid)-rank(b.uid) || byPerson(a,b));
}
function personAv(p, cls='av'){ const av=el('span',cls,initialsOf(p.name)); av.style.background=avatarColor(p.uid); av.setAttribute('aria-hidden','true'); return av; }
function renderSwitcher(){
  const box=$('switcher'); if(!box) return; box.innerHTML='';
  const others=pocketPeople();
  let shown=others.slice(0,SW_SHOWN);
  if (owner!==uid && !shown.some(p=>p.uid===owner)){ const cur=others.find(p=>p.uid===owner); if (cur) shown=[...shown.slice(0,SW_SHOWN-1), cur]; }
  shown.sort(byPerson);   // the same order while you tap between them: nothing jumps under your finger
  const more=others.length-shown.length;
  const all=[{uid, name:me}, ...shown];
  for (const p of all){
    const on = p.uid===owner, mine = p.uid===uid;
    const b=el('button','person'+(on?' on':'')); b.type='button'; b.dataset.uid=p.uid;
    b.setAttribute('aria-pressed', on?'true':'false');
    const pn=el('span','pn', mine ? t('me') : null); pn.dir='auto';
    // others: the first name shows (three fit side by side on a phone); screen readers get the whole name
    if (!mine){ const first=(p.name||'').trim().split(/\s+/)[0] || p.name; const v=el('span',null,first); v.setAttribute('aria-hidden','true'); pn.append(v); if (first!==p.name) pn.append(el('span','sr-only',p.name)); else v.removeAttribute('aria-hidden'); }
    if (!mine){ pn.appendChild(el('small',null,t(others.length>1 ? 'sharedTag' : 'sharedWithYouShort'))); b.title=t('sharedByName',{name:p.name}); }
    b.append(personAv(p), pn);
    b.onclick=()=>{ if(!on) openList(p.uid); };
    box.appendChild(b);
  }
  if (more>0){
    const m=el('button','person more'); const mn=el('span','more-n','+'+more); mn.dir='ltr'; m.appendChild(mn); m.type='button'; m.id='pocketMore'; m.setAttribute('aria-haspopup','dialog');
    m.setAttribute('aria-label', t('morePockets',{n:more})); m.title=t('morePockets',{n:more});
    m.onclick=openPocketPicker; box.appendChild(m);
  }
  box.classList.toggle('hidden', all.length<2);
  if ($('pocketPicker')) renderPocketPicker();
  const sb=$('shareBtn');
  if (sb){ sb.innerHTML=''; const ic=el('span','tab-ic'); ic.innerHTML=ICON.people; sb.append(ic, el('span','tab-l',t('sharingBtn'))); }   // v129: a tab at the bottom   // no number on it: a badge there read like an unread notification (the bell has those)
  updateTitle();
}
// ---- every pocket: a sheet with me and everyone who shares with me, recent first, then A to Z, with a search box ----
let pocketQuery='';
function closePocketPicker(){ const s=$('pocketPicker'); if(s){ s.remove(); const m=$('pocketMore'); if (m) m.focus(); } }
function openPocketPicker(){ pocketQuery=''; renderPocketPicker(true); }
function renderPocketPicker(first){
  let wrap=$('pocketPicker');
  if (!wrap){ wrap=el('div','sheet list-picker pocket-picker'); wrap.id='pocketPicker'; wrap.onclick=e=>{ if(e.target===wrap) closePocketPicker(); }; document.body.appendChild(wrap); }
  const old=$('pocketSearch'), hadFocus=old && document.activeElement===old;
  wrap.innerHTML='';
  const others=pocketPeople();
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('pocketsTitle',{n:others.length}));
  const top=el('div','sheet-top'); top.appendChild(el('h3',null,t('pocketsTitle',{n:others.length})));
  const x=el('button','sheet-x','✕'); x.type='button'; x.setAttribute('aria-label',t('close')); x.onclick=closePocketPicker; top.appendChild(x);
  box.appendChild(top);
  const i=document.createElement('input'); i.id='pocketSearch'; i.type='search'; i.enterKeyHint='search'; i.value=pocketQuery; i.autocomplete='off';
  i.placeholder=t('pocketSearchPh'); i.setAttribute('aria-label',t('pocketSearchPh'));
  const body=el('div','lp-body');
  const row=p=>{
    const mine=p.uid===uid, on=p.uid===owner;
    const r=el('button','lp-row'+(on?' on':'')); r.type='button'; r.dataset.uid=p.uid;
    const tx=el('span','lp-t'); const b=el('b',null,mine ? t('myLists') : t('listsOf',{name:p.name})); b.dir='auto'; tx.append(b, el('small',null,mine ? t('pocketYours') : t('sharedWithYouShort')));
    r.append(personAv(p,'av lp-av'), tx);
    if (on) r.appendChild(el('span','lp-on','✓'));
    r.onclick=()=>{ closePocketPicker(); if(!on) openList(p.uid); };
    return r;
  };
  const group=(key, ps)=>{ if(!ps.length) return; const g=el('div','lp-group'); g.appendChild(el('div','u-label',t(key))); const card=el('div','lp-card'); ps.forEach(p=>card.appendChild(row(p))); g.appendChild(card); body.appendChild(g); };
  const fill=()=>{
    body.innerHTML='';
    const meP={uid, name:me};
    if (pocketQuery){
      const hits=[meP, ...others].filter(p=>matches(p.uid===uid ? me+' '+t('me')+' '+t('myLists') : p.name, pocketQuery));
      group('pocketsFound', hits);
      if (!hits.length) body.appendChild(el('div','empty lp-none',t('noPocketMatch')));
      return;
    }
    // recent: the people opened lately (up to 5), then everyone else A to Z
    const r=recentPockets(), recent=others.filter(p=>r.includes(p.uid)).slice(0,5);
    group('pocketsRecent', [meP, ...recent]);
    group('pocketsAll', others.filter(p=>!recent.includes(p)).sort(byPerson));
  };
  i.oninput=()=>{ pocketQuery=i.value; fill(); };
  i.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); const f=body.querySelector('.lp-row'); if(f) f.click(); } if(e.key==='Escape'){ e.preventDefault(); closePocketPicker(); } };
  box.append(i, body); fill();
  wrap.appendChild(box);
  if (hadFocus || (first && window.innerWidth>600)) setTimeout(()=>{ try{ i.focus(); }catch(e){} }, hadFocus ? 0 : 60);
}
function updateTitle(){
  const op = sharedWithMe.find(x=>x.uid===owner);
  const l = curList();
  if (l){ $('title').textContent=''; $('title').append(listIcon('span','t-em',l.emoji), ' '+(owner===uid || !op ? l.name : t('listNameOf',{list:l.name, name:op.name}))); }
  else $('title').textContent = '📋 ' + (owner===uid || !op ? t('myLists') : t('listsOf',{name:op.name}));
  // v92: when this list, notebook or budget was made, under its title
  const lc=$('listCreated'); if (lc){ const at=l && l.createdAt; lc.textContent = at ? '📅 '+t('createdShort',{date:fmtShortDate(at)}) : ''; lc.title = at ? fmtCreated(at) : ''; lc.classList.toggle('hidden', !at); }
}
function renderListDesc(){
  const d=$('listDesc'); if(!d) return;
  const l = allLists().find(x=>x.id===listId);
  const txt = l && l.description ? l.description : '';
  d.innerHTML='';
  if (txt) d.appendChild(el('div','ld-text',txt));
  d.classList.toggle('hidden', !txt);
}
// ---- all lists: a sheet with every list, notebook and budget, grouped, with a search box ----
let pickQuery='';
function closeListPicker(){ const s=$('listPicker'); if(s) s.remove(); }
function openListPicker(){ pickQuery=''; renderListPicker(true); }
function renderListPicker(first){
  let wrap=$('listPicker');
  if (!wrap){ wrap=el('div','sheet list-picker'); wrap.id='listPicker'; wrap.onclick=e=>{ if(e.target===wrap) closeListPicker(); }; document.body.appendChild(wrap); }
  wrap.innerHTML='';
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('allLists'));
  const top=el('div','sheet-top'); top.appendChild(el('h3',null,t('allLists')));
  const x=el('button','sheet-x','✕'); x.type='button'; x.setAttribute('aria-label',t('close')); x.onclick=closeListPicker; top.appendChild(x);
  box.appendChild(top);
  const i=document.createElement('input'); i.id='listSearch'; i.type='search'; i.enterKeyHint='search'; i.value=pickQuery; i.autocomplete='off';
  i.placeholder=t('searchLists'); i.setAttribute('aria-label',t('searchLists'));
  const body=el('div','lp-body');
  const fill=()=>{
    body.innerHTML=''; let n=0;
    const all=allLists().filter(l=>!l.builtIn && (!pickQuery || matches(l.name+' '+(l.description||''), pickQuery)));
    const groups=[['grpLists', l=>!l.archived && isChecklist(l)], ['grpNotebooks', l=>!l.archived && l.type==='notes'], ['grpBudgets', l=>!l.archived && l.type==='budget'], ['grpSplits', l=>!l.archived && l.type==='split'], ['grpWeights', l=>!l.archived && l.type==='weight'], ['grpCollects', l=>!l.archived && l.type==='collect'], ['grpCircles', l=>!l.archived && l.type==='circle'], ['grpContacts', l=>!l.archived && l.type==='contacts'], ['grpReminders', l=>!l.archived && l.type==='reminders'], ['grpArchived', l=>l.archived]];
    for (const [key,test] of groups){
      const mine=all.filter(l=>test(l) && peopleOnly(l)), ls=all.filter(l=>test(l) && !mine.slice(1).includes(l)); if(!ls.length) continue;   // my contacts are one thing here
      const g=el('div','lp-group'); g.appendChild(el('div','u-label',t(key)+' · '+ls.length));
      const card=el('div','lp-card');
      for (const l of ls){
        const on=l.id===listId;
        const r=el('button','lp-row'+(on?' on':'')); r.type='button'; r.dataset.list=l.id;
        const tx=el('span','lp-t'); tx.appendChild(el('b',null,peopleOnly(l) ? t('grpContacts') : l.name)); if (l.description && !peopleOnly(l)) tx.appendChild(el('small',null,l.description));
        r.append(listIcon('span','lp-em',l.emoji), tx);
        if (l.archived) r.appendChild(el('span','tag tag-archived',t('archivedTag')));
        else if (owner!==uid && myRoleOn(owner,l.id)==='view') r.appendChild(el('span','tag',t('viewOnly')));
        if (on) r.appendChild(el('span','lp-on','✓'));
        r.onclick=()=>{ closeListPicker(); if(!on) openList(owner, l.id); };
        card.appendChild(r); n++;
      }
      g.appendChild(card); body.appendChild(g);
    }
    if (!n) body.appendChild(el('div','empty lp-none',t('noListMatches')));
  };
  i.oninput=()=>{ pickQuery=i.value; fill(); };
  i.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); const f=body.querySelector('.lp-row'); if(f) f.click(); } if(e.key==='Escape'){ e.preventDefault(); closeListPicker(); } };
  box.append(i, body); fill();
  if (owner===uid){ const nb=el('button','btn btn-primary lp-new',t('newAny')); nb.type='button'; nb.onclick=()=>{ closeListPicker(); openNewMenu(); }; box.appendChild(nb); }
  wrap.appendChild(box);
  if (first && window.innerWidth>600) setTimeout(()=>{ try{ i.focus(); }catch(e){} },60);
}
// the switcher's second line: the kind of list and what's left ("Packing · 3 to pack")
function updateSwitchSub(){
  const sub=document.querySelector('#listSearchBtn .sw-sub'); if (!sub) return;
  const l=allLists().find(x=>x.id===listId); if (!l){ sub.textContent=''; return; }
  const ty=TYPES[l.type] ? l.type : 'shopping', kind=has('type_'+ty) ? t('type_'+ty) : '';
  const left=$('titleCount') ? $('titleCount').textContent : '';
  sub.textContent=[kind,left].filter(Boolean).join(' · ');
}
// ---- v81: the home page: every list, notebook and budget, grouped, with a search box, + New and ✎ to manage each ----
$('pageBack').onclick=()=>goHome();
function goHome(){
  contactId=null;
  if (noteEd) closeNote(true);
  if (itemQuery || itemSearchOn) toggleItemSearch(false);
  homeView=true; if (homeStats) homeStats.at=0; if (sharedHome) sharedHome.at=0; setSlim(false); renderLists(); render(); window.scrollTo(0,0);
}
function openFromHome(l){
  homeView=false; homeQuery='';
  if (l.id===listId){ renderLists(); render(); } else openList(owner, l.id);
  window.scrollTo(0,0);
}
// v82: what's in each list, notebook and budget, for the home page (counts, progress, search inside them).
// The open list uses what is already on screen; the others show the copy kept on this phone at once, are read
// again, and are then good for 30 seconds.
let homeStats=null, homeStatsBusy=null, homeFilter='all', homePage=0;
const HOME_PAGE_SIZE=20;
function homeStatsKey(){ return owner+'|'+allLists().map(l=>l.id).join(','); }
async function loadHomeStats(){
  const key=homeStatsKey();
  if (homeStatsBusy===key || (homeStats && homeStats.key===key && Date.now()-homeStats.at<30000)) return;
  homeStatsBusy=key; const o=owner, data=new Map(homeStats && homeStats.key===key ? homeStats.data : []);
  const inside=l=>collection(listBase(o,l.id)+(l.type==='notes'?'notes':'items'));
  for (const l of allLists()){ const c=keptCollection(inside(l)); if (c) data.set(l.id, c.docs.map(d=>({...d.data(), id:d.id}))); }
  homeStats={key, at:0, data};
  await Promise.all(allLists().map(async l=>{
    try{
      const s=await readCollection(inside(l));
      data.set(l.id, s.docs.map(d=>({...d.data(), id:d.id})));
    }catch(e){}
  }));
  if (homeStatsBusy===key) homeStatsBusy=null;
  if (o!==owner || !homeStats || homeStats.data!==data) return;   // someone else's page, or other lists, by now
  homeStats={key, at:Date.now(), data};
  if (homeView && hasList()) render();
}
function homeDocs(l){
  if (l.id===listId && db && (l.type==='notes' ? notesSeen : itemsSeen)) return l.type==='notes' ? [...notes.values()] : [...items.values()];
  return homeStats && homeStats.key===homeStatsKey() ? homeStats.data.get(l.id) || null : null;
}
const KIND_TINT = { notes:'#e0912b', budget:'#16a34a', split:'#0d9488', weight:'#7c3aed', collect:'#b45309', circle:'#0369a1', contacts:'#4f46e5', reminders:'#e11d48' };
// one line that says where a list stands: "4 to get · 2 in cart", "3 notes", "120 SAR left of 500 SAR"
function homeStatus(l, docs){
  if (!docs) return {text:'', ratio:null};
  if (l.type==='notes') return {text: docs.length ? notesCount(docs.length) : t('homeEmptyNb'), ratio:null};
  if (l.type==='reminders'){
    const R=reminderSummary(docs, Date.now());
    if (!R.open) return {text:t(docs.length ? 'rHomeAllDone' : 'homeEmptyReminders'), ratio:null};
    return {text: R.next ? t('rHomeNext',{when:fmtDue(R.next.due)}) : itemsCount(R.open), ratio:null};
  }
  if (l.type==='weight'){
    if (!docs.length) return {text:t('homeEmptyWeight'), ratio:null};
    const W=weightSummary(docs, l.start, l.goal, l.aim), w=v=>wfmt(v,l);
    return {text: W.reached ? t('wHomeReached',{w:w(W.current)}) : W.toGo!==null ? t('wHomeGoal',{w:w(W.current), n:w(W.toGo)}) : t('wHome',{w:w(W.current)}),
      ratio: W.pct===null ? null : W.pct/100, level:'ok'};
  }
  if (l.type==='collect'){
    if (!docs.length) return {text:t('homeEmptyCollect'), ratio:null};
    const C=collectSummary(docs, l.goal), m=v=>money(v,l);
    return {text: C.goal!==null ? t('cSummaryGoal',{amount:m(C.collected), goal:m(C.goal)}) : t('cSummary',{amount:m(C.collected), n:peopleCount(C.paidCount)}),
      ratio: C.pct===null ? null : C.pct/100, level:'ok'};
  }
  if (l.type==='contacts') return {text:docs.length ? contactsCount(docs.length) : t('homeEmptyContacts'), ratio:null};
  if (l.type==='circle'){
    if (!docs.length) return {text:t('homeEmptyCollect'), ratio:null};
    const C=circleSummary(docs, l);
    return {text: !C.started ? t('ciHomeNew',{n:peopleCount(C.n)}) : C.done ? t('ciHomeDone',{n:C.n}) : t('ciHome',{i:C.now, n:C.n, name:C.rounds[C.now-1].who.name||''}),
      ratio: C.started ? C.given/C.n : null, level:'ok'};
  }
  if (l.type==='split'){
    const S=budgetSummary(docs, null);
    const ex=docs.filter(d=>!isPayment(d)).length;
    return {text: ex ? t('sSummary',{n:expensesCount(ex), total:money(S.total,l)}) : t('homeEmptySplit'), ratio:null};
  }
  if (l.type==='budget'){
    const S=budgetSummary(docs, l.limit), m=v=>money(v,l);
    if (!docs.length) return {text:t('homeEmptyBudget'), ratio:S.limit===null?null:0};
    return {text: S.limit===null ? t('bSummary',{n:entriesCount(docs.length), total:m(S.total)})
      : S.over ? t('bSummaryOver',{over:m(-S.left), limit:m(S.limit)}) : t('bSummaryLeft',{left:m(S.left), limit:m(S.limit)}),
      ratio: S.limit===null ? null : S.ratio, over:S.over, level:(budgetLevel(S, new Date(), budgetPeriod(l, [], new Date(), docs))||{}).level};
  }
  const todo=docs.filter(i=>!i.done).length, done=docs.length-todo;
  if (!docs.length) return {text:t('homeEmptyList'), ratio:null};
  if (!todo) return {text:t('homeAllDone',{n:done}), ratio:1};
  const ty=TYPES[l.type] ? l.type : 'shopping', k=ty!=='shopping' && has('summary_'+ty) ? 'summary_'+ty : 'summary';
  return {text:t(k,{todo, done}), ratio: done/docs.length};
}
// things inside a list that match the search: item names and notes, note titles and text
function homeHits(l, docs, q){
  if (!q || !docs) return [];
  return docs.filter(d=> l.type==='notes' ? noteMatches(parseNote('', d), q) : l.type==='contacts' ? contactMatches(d, q) : matches(String(d.name||'')+' '+String(d.note||''), q))
    .map(d=> l.type==='notes' ? noteTitle(parseNote('', d)) : String(d.name||''));
}
// who else has this list: the people I share it with (my lists) shown as small avatars
function homeSharedWith(l){
  if (owner!==uid) return [];
  return sharePeople().filter(p=>p.access && p.access[l.id]);
}
// v83: lists, notebooks and budgets other people share with me, shown in My pocket under "Shared with you".
// The copies kept on this phone show at once; each list is then read again and updated on its own, so one slow
// answer never holds back the others.
let sharedHome=null, sharedHomeBusy=null;   // sharedHomeBusy: the key being read now
function sharedHomeKey(){ return sharedWithMe.filter(sharesWithMe).map(p=>p.uid+':'+Object.keys(p.lists).sort().join(',')).join('|'); }
async function loadSharedHome(){
  const key=sharedHomeKey();
  if (sharedHomeBusy===key || (sharedHome && sharedHome.key===key && Date.now()-sharedHome.at<30000)) return;
  sharedHomeBusy=key;
  const before=sharedHome ? sharedHome.rows : [], found=new Map(), cur=sharedHome={key, at:0, rows:[]};
  const metaRef=(o,id)=>doc('ulists/'+o+'/lists/'+id);
  const docsRef=(o,l)=>collection(listBase(o,l.id)+(l.type==='notes'?'notes':'items'));
  const listOf=(id,s)=>{
    const v=s.exists() ? (s.data()||{}) : (id==='main' ? {} : null);
    if (!v || (id==='main' && v.deleted)) return null;
    return id==='main' ? {id:'main', ...parseMain(v), name:parseMain(v).name||t('mainList')} : parseList(id, v);
  };
  const dataOf=c=>c.docs.map(d=>d.data()||{});
  const put=(k,row)=>{
    const same=JSON.stringify(found.get(k)||null)===JSON.stringify(row);
    if (row) found.set(k,row); else found.delete(k);
    cur.rows=[...found.values()].sort((a,b)=>a.sh.name.localeCompare(b.sh.name, lang) || a.l.name.localeCompare(b.l.name, lang));
    return !same;
  };
  const show=()=>{ if (sharedHome===cur && homeView && hasList() && owner===uid) render(); };
  const want=sharedWithMe.filter(sharesWithMe).flatMap(p=>Object.entries(p.lists).map(([id, role])=>({k:p.uid+'/'+id, p, id, role})));
  // the page being drawn now uses these straight away
  for (const {k,p,id,role} of want){
    const s=keptDoc(metaRef(p.uid,id)), l=s && listOf(id,s);
    if (l){ const c=keptCollection(docsRef(p.uid,l)); put(k, {l, sh:{o:p.uid, name:p.name, role, docs:c ? dataOf(c) : null}}); }
    else if (!s){ const old=before.find(r=>r.sh.o===p.uid && r.l.id===id); if (old) put(k, {l:old.l, sh:{...old.sh, name:p.name, role}}); }
  }
  let missed=false;   // couldn't reach the server: read again the next time the page is drawn
  await Promise.all(want.map(async ({k,p,id,role})=>{
    try{
      const l=listOf(id, await readDoc(metaRef(p.uid,id)));
      if (!l){ if (put(k,null)) show(); return; }
      const row=docs=>({l, sh:{o:p.uid, name:p.name, role, docs}}), had=found.get(k);
      if (put(k, row(had && had.l.type===l.type ? had.sh.docs : null))) show();
      const docs=dataOf(await readCollection(docsRef(p.uid,l)));
      if (put(k, row(docs))) show();
    }catch(e){ if (e.code==='unavailable') missed=true; else if (e.code==='permission-denied' && put(k,null)) show(); }
  }));
  if (sharedHomeBusy===key) sharedHomeBusy=null;
  cur.at=missed ? 0 : Date.now();
}
function openShared(o, lid){ homeQuery=''; homePage=0; openList(o, lid); window.scrollTo(0,0); }
// ---- v101: My pocket view: each person picks a layout, a sort order and what rows show; kept on this device ----
const HOME_LAYOUTS=['rows','compact','grid','cards','shelves','recent'], HOME_SORTS=['own','changed','name','newest','todo'];
const HOME_VIEW_DEFAULT={layout:'rows', sort:'own', group:true, dates:true, desc:true};
// v178: each kind can have its own order (kinds: {budget:'spent'}); a kind without one follows the View menu
const KIND_SORTS=['own','changed','newest','oldest','name','nameZ'], KIND_SORTS_ONLY={list:['todo'], budget:['spent']};
// people are A to Z unless asked otherwise: they have no order of their own, and no "last changed"
const kindSorts = k => k==='contacts' ? ['name','nameZ','newest','oldest'] : [...KIND_SORTS, ...(KIND_SORTS_ONLY[k]||[])];
const kindSort = k => { const v=getHomePrefs(); return v.kinds[k] || (k==='contacts' && !kindSorts(k).includes(v.sort) ? 'name' : v.sort); };
function setKindSort(k, sort){
  const v=getHomePrefs(), kinds={...v.kinds}; delete kinds[k];
  if (sort!==v.sort) kinds[k]=sort;
  setHomePrefs({kinds});
}
let homePrefs=null;
function homePrefsKey(){ return 'listsHomeView:'+(uid||''); }
function getHomePrefs(){
  if (homePrefs && homePrefs.uid===uid) return homePrefs.v;
  let v={}; try{ v=JSON.parse(localStorage.getItem(homePrefsKey())||'{}')||{}; }catch(e){}
  v={...HOME_VIEW_DEFAULT, ...v};
  if (!HOME_LAYOUTS.includes(v.layout)) v.layout='rows';
  if (!HOME_SORTS.includes(v.sort)) v.sort='own';
  for (const k of ['group','dates','desc']) v[k]=v[k]!==false;
  v.kinds=Object.fromEntries(Object.entries(v.kinds && typeof v.kinds==='object' ? v.kinds : {}).filter(([k,s])=>kindSorts(k).includes(s)));
  homePrefs={uid, v}; return v;
}
function setHomePrefs(ch){
  const v={...getHomePrefs(), ...ch}; homePrefs={uid, v};
  try{ localStorage.setItem(homePrefsKey(), JSON.stringify(v)); }catch(e){}
  homePage=0; if (homeView) renderHome();
  if ($('viewSheet')) renderViewSheet();
}
const LAYOUT_ICONS = {
  rows:'<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/>',
  compact:'<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  grid:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  cards:'<rect x="3" y="3" width="18" height="11" rx="2.5"/><path d="M3 18h18M3 21h12"/>',
  shelves:'<rect x="2" y="4" width="7" height="7" rx="1.5"/><rect x="11" y="4" width="7" height="7" rx="1.5"/><path d="M20 4v7"/><rect x="2" y="14" width="7" height="7" rx="1.5"/><rect x="11" y="14" width="7" height="7" rx="1.5"/><path d="M20 14v7"/>',
  recent:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const layoutIcon = (k, size=20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LAYOUT_ICONS[k]}</svg>`;
const LAYOUT_TEXT = { rows:'layRows', compact:'layCompact', grid:'layGrid', cards:'layCards', shelves:'layShelves', recent:'layRecent' };
const SORT_TEXT = { own:'sortOwn', changed:'sortChanged', name:'sortName', newest:'sortNewest', oldest:'sortOldest', nameZ:'sortNameZ', todo:'sortTodo', spent:'sortSpent' };
function closeViewSheet(){ const s=$('viewSheet'); if (s) s.remove(); document.removeEventListener('keydown', viewSheetKeys); const b=$('homeViewBtn'); if (b) b.focus(); }
function viewSheetKeys(e){ if (e.key==='Escape'){ e.preventDefault(); closeViewSheet(); } }
function openViewSheet(){ renderViewSheet(); document.addEventListener('keydown', viewSheetKeys); setTimeout(()=>{ const f=document.querySelector('#viewSheet .vw-lay.on'); if (f) f.focus(); },50); }
function renderViewSheet(){
  const v=getHomePrefs();
  let wrap=$('viewSheet');
  if (!wrap){ wrap=el('div','sheet view-sheet'); wrap.id='viewSheet'; wrap.onclick=e=>{ if (e.target===wrap) closeViewSheet(); }; document.body.appendChild(wrap); }
  const focusId = document.activeElement && wrap.contains(document.activeElement) ? document.activeElement.dataset.vw : null;
  wrap.innerHTML='';
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','viewSheetTitle');
  const top=el('div','sheet-top'); const h=el('h3',null,t('viewTitle')); h.id='viewSheetTitle'; top.appendChild(h);
  const done=el('button','vw-done',t('viewDone')); done.type='button'; done.id='viewDone'; done.onclick=closeViewSheet; top.appendChild(done);
  box.appendChild(top);
  box.appendChild(el('div','vw-sec',t('viewLayout')));
  const lays=el('div','vw-lays'); lays.setAttribute('role','radiogroup'); lays.setAttribute('aria-label',t('viewLayout'));
  for (const k of HOME_LAYOUTS){
    const b=el('button','vw-lay'+(v.layout===k?' on':'')); b.type='button'; b.dataset.layout=k; b.dataset.vw='lay-'+k;
    b.setAttribute('role','radio'); b.setAttribute('aria-checked', v.layout===k?'true':'false');
    b.innerHTML=layoutIcon(k, 24); b.appendChild(el('span',null,t(LAYOUT_TEXT[k])));
    b.onclick=()=>setHomePrefs({layout:k}); lays.appendChild(b);
  }
  box.appendChild(lays);
  if (v.layout==='recent') box.appendChild(el('p','vw-note',t('viewRecentNote')));
  else {
    box.appendChild(el('div','vw-sec',t('viewSort')));
    const so=el('div','vw-sorts'); so.setAttribute('role','radiogroup'); so.setAttribute('aria-label',t('viewSort'));
    for (const k of HOME_SORTS){
      const b=el('button','chip'+(v.sort===k?' on':'')); b.type='button'; b.dataset.sort=k; b.dataset.vw='sort-'+k;
      b.setAttribute('role','radio'); b.setAttribute('aria-checked', v.sort===k?'true':'false');
      b.textContent=t(SORT_TEXT[k]); b.onclick=()=>setHomePrefs({sort:k, kinds:{}}); so.appendChild(b);
    }
    box.appendChild(so);
  }
  box.appendChild(el('div','vw-sec',t('viewShow')));
  // only the switches that change something in this layout: dates show on rows, descriptions everywhere but compact
  const toggles = [];
  if (v.layout!=='recent' && v.layout!=='shelves') toggles.push(['group','viewGroup','viewGroupSub']);
  if (v.layout==='rows') toggles.push(['dates','viewDates',null]);
  if (v.layout!=='compact') toggles.push(['desc','viewDesc',null]);
  for (const [k,title,sub] of toggles){
    const r=el('label','vw-tg'); const tx=el('span','vw-tx'); tx.appendChild(el('b',null,t(title))); if (sub) tx.appendChild(el('small',null,t(sub)));
    const i=document.createElement('input'); i.type='checkbox'; i.className='vw-switch'; i.setAttribute('role','switch'); i.id='view_'+k; i.dataset.vw='tg-'+k; i.checked=!!v[k];
    i.onchange=()=>setHomePrefs({[k]:i.checked});
    r.append(tx, i); box.appendChild(r);
  }
  if (owner===uid && pinnableHere().length){
    const pr=el('button','vw-pins'); pr.type='button'; pr.id='viewPins'; pr.dataset.vw='pins'; pr.setAttribute('aria-haspopup','dialog'); pr.innerHTML=PIN_SVG;
    pr.append(el('b',null,t('pinChoose')), el('span','n',pinnedShown()+'/'+PINS_MAX), el('span','chev','›')); pr.onclick=()=>{ closeViewSheet(); openPinSheet(); }; box.appendChild(pr);
  }
  const same = Object.keys(HOME_VIEW_DEFAULT).every(k=>v[k]===HOME_VIEW_DEFAULT[k]) && !Object.keys(v.kinds).length;
  if (!same){ const rs=el('button','btn vw-reset',t('viewReset')); rs.type='button'; rs.id='viewReset'; rs.dataset.vw='reset'; rs.onclick=()=>setHomePrefs({...HOME_VIEW_DEFAULT, kinds:{}}); box.appendChild(rs); }
  wrap.appendChild(box);
  if (focusId){ const f=wrap.querySelector('[data-vw="'+focusId+'"]'); if (f) f.focus(); else done.focus(); }
}
// v178: the order of one kind, chosen from the button in its heading; a tap picks it and closes
const sortText = (k, s) => t(s==='own' && (owner!==uid || k==='shared' || k==='archived') ? 'sortUsual' : SORT_TEXT[s]);
function closeSortSheet(){ const s=$('sortSheet'); if (s) s.remove(); document.removeEventListener('keydown', sortSheetKeys); const b=$('homeSortBtn'); if (b) b.focus(); }
function sortSheetKeys(e){ if (e.key==='Escape'){ e.preventDefault(); closeSortSheet(); } }
function openSortSheet(k, key){
  const now=kindSort(k), wrap=el('div','sheet view-sheet'); wrap.id='sortSheet'; wrap.onclick=e=>{ if (e.target===wrap) closeSortSheet(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','sortSheetTitle');
  const top=el('div','sheet-top'), h=el('h3',null,t('sortKindTitle',{kind:t(key)})); h.id='sortSheetTitle';
  const x=el('button','vw-done',t('cancel')); x.type='button'; x.id='sortCancel'; x.onclick=closeSortSheet; top.append(h, x);
  const opts=el('div','sort-opts'); opts.setAttribute('role','radiogroup'); opts.setAttribute('aria-labelledby','sortSheetTitle');
  for (const s of kindSorts(k)){
    const b=el('button','sort-opt'+(s===now?' on':'')); b.type='button'; b.dataset.sort=s; b.setAttribute('role','radio'); b.setAttribute('aria-checked', s===now?'true':'false');
    b.appendChild(el('span',null,sortText(k, s)));
    if (s===now) b.insertAdjacentHTML('beforeend','<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
    b.onclick=()=>{ setKindSort(k, s); closeSortSheet(); }; opts.appendChild(b);
  }
  box.append(top, opts); wrap.appendChild(box); document.body.appendChild(wrap);
  document.addEventListener('keydown', sortSheetKeys); setTimeout(()=>{ const f=wrap.querySelector('.sort-opt.on'); if (f) f.focus(); },50);
}
// nothing to sort with one entry, and Recent is always the latest changes first
function homeSortBtn(k, key, n){
  if (n<2 || getHomePrefs().layout==='recent') return null;
  const now=sortText(k, kindSort(k)), b=el('button','home-sort'); b.type='button'; b.id='homeSortBtn'; b.dataset.sort=kindSort(k); b.setAttribute('aria-haspopup','dialog');
  b.setAttribute('aria-label',t('sortKindAria',{kind:t(key), sort:now}));
  b.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4"/></svg>';
  b.appendChild(el('span',null,now)); b.onclick=()=>openSortSheet(k, key); return b;
}
// when anything in a list last changed: made, ticked, edited, added to
function homeChanged(l, docs){
  let m=+l.createdAt||0;
  for (const d of docs||[]) m=Math.max(m, +d.createdAt||0, +d.doneAt||0, +d.updatedAt||0);
  return m;
}
function homeTodo(l, docs){ return isChecklist(l) && docs ? docs.filter(i=>!i.done).length : -1; }
function homeSorter(sort){
  const nm=(a,b)=>a.l.name.localeCompare(b.l.name, lang);
  if (sort==='name') return nm;
  if (sort==='changed') return (a,b)=>b.changed-a.changed || nm(a,b);
  if (sort==='newest') return (a,b)=>(+b.l.createdAt||0)-(+a.l.createdAt||0) || nm(a,b);
  if (sort==='oldest') return (a,b)=>(+a.l.createdAt||0)-(+b.l.createdAt||0) || nm(a,b);
  if (sort==='nameZ') return (a,b)=>nm(b,a);
  // amounts in different currencies can't be compared: each currency stays together
  if (sort==='spent') return (a,b)=>String(a.l.currency||'').localeCompare(String(b.l.currency||'')) || b.spent-a.spent || nm(a,b);
  if (sort==='todo') return (a,b)=>b.todo-a.todo || nm(a,b);
  return null;
}
// everything one entry in My pocket needs, whatever the layout
function homeInfo(l, ed, sh){
  if (sh) ed=false;
  const ty=TYPES[l.type] ? l.type : 'shopping', docs=sh ? sh.docs : homeDocs(l), st=homeStatus(l, docs);
  const hits=homeHits(l, docs, homeQuery), kind=has('type_'+ty) ? t('type_'+ty) : '';
  let meta;
  if (homeQuery && hits.length) meta=t('homeHits',{n:hits.length, names:hits.slice(0,3).join(', ')});
  else {
    // the section already says notebook or budget; for lists the kind (Shopping, Packing…) helps. Done count shows as the bar.
    const stx = st.ratio!==null && isChecklist(l) && st.ratio<1 ? st.text.split(' · ')[0] : st.text;
    meta=[sh?sh.name:'', isChecklist(l)?kind:'', stx || (docs ? '' : '…')].filter(Boolean).join(' · ');
  }
  // compact rows have room for a few words only
  let short='';
  if (homeQuery && hits.length) short=t('recipeFound',{n:hits.length});
  else if (l.type==='budget' && st.ratio!==null && st.ratio!==undefined) short=Math.round(st.ratio*100)+'%';
  else if (l.type==='collect' && st.ratio!==null && st.ratio!==undefined) short=Math.round(st.ratio*100)+'%';
  else if (l.type==='weight' || l.type==='reminders' || l.type==='circle' || l.type==='contacts') short=st.text.split(' · ')[0];
  else if (st.ratio!==null && isChecklist(l) && st.ratio<1) short=st.text.split(' · ')[0];
  else short=st.text;
  return {l, ed, sh, ty, docs, st, hits, meta, short, kind};
}
function homeSide(I){
  const {l, ed, sh}=I, side=el('span','home-side');
  if (sh){
    const a=el('span','av home-owner',initialsOf(sh.name)); a.style.background=avatarColor(sh.o); a.title=t('sharedByName',{name:sh.name}); a.setAttribute('aria-label',a.title);
    // only "View only" is called out here: editing is the usual case and the row needs the room for the name
    if (sh.role==='view') side.appendChild(el('span','tag',t('viewOnly')));
    side.appendChild(a);
  } else if (!ed){
    const r=myRoleOn(owner,l.id); side.appendChild(el('span','tag'+(r==='view'?'':' tag-edit'), t(r==='view'?'viewOnly':'canEditShort')));
  } else {
    const ppl=homeSharedWith(l);
    if (ppl.length){
      const avs=el('span','home-avs'); avs.title=t('homeSharedWith',{names:ppl.map(p=>p.name).join(', ')});
      avs.setAttribute('aria-label', avs.title);
      for (const p of ppl.slice(0,3)){ const a=el('span','av',initialsOf(p.name)); a.style.background=p.pending?'#9aa5a0':avatarColor(p.uid); avs.appendChild(a); }
      if (ppl.length>3) avs.appendChild(el('span','av more','+'+(ppl.length-3)));
      side.appendChild(avs);
    }
  }
  return side;
}
function homeBar(st){
  if (st.ratio===null || st.ratio===undefined) return null;
  const bar=el('span','home-bar'+(st.over?' over':'')+(st.level?' lvl-'+st.level:'')); const i=document.createElement('i'); i.style.width=Math.round(st.ratio*100)+'%'; bar.appendChild(i); return bar;
}
function homeRing(st, label){
  if (st.ratio===null || st.ratio===undefined) return null;
  const r=el('span','home-ring'+(st.over?' over':'')+(st.level?' lvl-'+st.level:'')), c=2*Math.PI*15, f=Math.min(1, Math.max(0, st.ratio));
  r.innerHTML='<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" class="bg"/><circle cx="18" cy="18" r="15" class="fg" stroke-dasharray="'+(f*c).toFixed(1)+' '+c.toFixed(1)+'" transform="rotate(-90 18 18)"/></svg>';
  if (label) r.appendChild(el('b',null,Math.round(st.ratio*100)+'%'));
  return r;
}
function homeDateEl(l){
  const v=getHomePrefs();
  if (l.archived) return el('small','home-date home-archived','📦 '+(l.archivedAt ? t('archivedOn',{date:fmtShortDate(l.archivedAt)}) : t('archivedTag')));
  if (v.dates && l.createdAt){ const cd=el('small','home-date',t('createdShort',{date:fmtShortDate(l.createdAt)})); cd.title=fmtCreated(l.createdAt); return cd; }
  return null;
}
const KIND_GROUP = l => isChecklist(l) ? 'grpLists' : l.type==='notes' ? 'grpNotebooks' : l.type==='budget' ? 'grpBudgets' : l.type==='split' ? 'grpSplits' : l.type==='weight' ? 'grpWeights' : l.type==='collect' ? 'grpCollects' : l.type==='circle' ? 'grpCircles' : l.type==='contacts' ? 'grpContacts' : l.type==='reminders' ? 'grpReminders' : 'grpLists';
// one entry in My pocket in the chosen layout; the button that opens it is always .home-open and the name its only <b>
function homeEntry(l, ed, sh, layout, inPinned){
  const I=homeInfo(l, ed, sh), v=getHomePrefs(); ed=I.ed;
  const row=el('div','home-row lay-'+layout+' k-'+(isChecklist(l)?'list':l.type)+(sh?' shared':'')); row.dataset.list=l.id;
  if (sh) row.dataset.owner=sh.o;
  if (KIND_TINT[l.type]) row.style.setProperty('--kind', KIND_TINT[l.type]);
  else if (sh && layout!=='rows') row.style.setProperty('--kind', 'var(--amber)');
  const open=el('button','home-open'); open.type='button';
  const nm=el('b',null,l.name); nm.dir='auto';
  const meta=el('small','home-meta',I.meta);
  const desc = l.description && v.desc && !(homeQuery && I.hits.length) ? el('small','home-desc',l.description) : null;
  if (desc) desc.dir='auto';
  const em=listIcon('span','home-em',l.emoji);
  // outside the Pinned section a pinned one carries a small pin on its icon
  if (!inPinned && !l.archived && isPinned(sh ? sh.o : owner, l.id)){ row.classList.add('pinned'); const pb=el('span','home-pin'); pb.setAttribute('role','img'); pb.setAttribute('aria-label',t('grpPinned')); pb.innerHTML=PIN_SVG; em.appendChild(pb); }
  if (l.archived && (layout==='rows' || layout==='compact' || layout==='recent')){
    // v167: an archived one says what it is and when it was put away, the same in every layout with rows
    row.classList.add('arch-row');
    const tx=el('span','home-t'), on=l.archivedAt ? t('archivedOn',{date:fmtShortDate(l.archivedAt)}) : t('archivedTag');
    tx.append(nm, el('small','home-meta home-archived', homeQuery && I.hits.length ? I.meta : [sh?sh.name:'', I.kind, on].filter(Boolean).join(' · ')));
    if (desc) tx.appendChild(desc);
    open.append(em, tx); if (sh || !ed) open.append(homeSide(I), el('span','home-chev','›'));
  } else if (layout==='compact'){
    open.append(em, nm, el('span','home-st',I.short));
    const ring=homeRing(I.st); if (ring) open.appendChild(ring);
    if (sh || !ed) open.appendChild(homeSide(I));
    if (!ed || l.builtIn) open.appendChild(el('span','home-chev','›'));
  } else if (layout==='grid' || layout==='shelves'){
    const tx=el('span','home-t'); tx.append(nm, meta); if (desc) tx.appendChild(desc);
    const bar=homeBar(I.st);
    open.append(em, homeSide(I), tx); if (bar) open.appendChild(bar);
  } else if (layout==='cards'){
    const band=el('span','home-band'); band.append(em, homeSide(I));
    const body=el('span','home-cbody'), tx=el('span','home-t'); tx.append(nm, meta); if (desc) tx.appendChild(desc);
    const changed=homeChanged(l, I.docs); if (changed && !l.archived) tx.appendChild(el('small','home-when',ago(changed)));
    else { const d=homeDateEl(l); if (d) tx.appendChild(d); }
    body.appendChild(tx); const ring=homeRing(I.st, true); if (ring) body.appendChild(ring);
    open.append(band, body);
  } else {
    // rows, and recent: rows with the kind as a small tag and when it last changed
    const tx=el('span','home-t');
    if (layout==='recent'){ const tl=el('span','home-tline'), ch=homeChanged(l, I.docs); tl.appendChild(nm); if (ch) tl.appendChild(el('small','home-when',ago(ch))); tx.appendChild(tl); }
    else tx.appendChild(nm);
    if (layout==='recent'){ const m=el('small','home-meta'); m.append(el('span','home-kind',t(sh?'grpShared':KIND_GROUP(l))), document.createTextNode(I.meta)); tx.appendChild(m); }
    else tx.appendChild(meta);
    if (desc) tx.appendChild(desc);
    if (layout!=='recent'){ const d=homeDateEl(l); if (d) tx.appendChild(d); }
    const bar=homeBar(I.st); if (bar) tx.appendChild(bar);
    // recent keeps the room for the name and when; people show on shared ones only
    open.append(em, tx); if (layout!=='recent' || sh || !ed) open.appendChild(homeSide(I));
    if (!ed || l.builtIn) open.appendChild(el('span','home-chev','›'));
  }
  open.onclick=()=> sh ? openShared(sh.o, l.id) : openFromHome(l);
  row.appendChild(open);
  if (l.archived) row.classList.add('archived');
  if (ed && l.archived){
    const r=el('button','home-restore'); r.type='button'; r.setAttribute('aria-label',t('restoreAria',{name:l.name})); r.title=t('restore');
    r.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
    r.onclick=()=>archiveList(l, false); row.appendChild(r);
  }
  // the Reminders page is always there: nothing to rename, archive or delete
  if (ed && !l.builtIn){
    const e=document.createElement('button'); e.type='button'; e.className='home-edit'; e.setAttribute('aria-label',t('editListAria',{name:l.name})); e.title=t('homeManage');
    e.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
    e.onclick=()=>openListSheet(l); row.appendChild(e);
  }
  return row;
}
// ---- v185: up to ten pinned to the top of My pocket: one's own or shared ones, kept in the account (users/{me}/home/pins) ----
const PINS_MAX=10, PIN_SVG='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="pf" d="M9 3h6l-1 7 4 3.5V16H6v-2.5L10 10z"/><path d="M12 16v5"/></svg>';
let pins={};   // 'owner~list' -> when it was pinned
const pinKey=(o, id)=>o+'~'+id, isPinned=(o, id)=>!!pins[pinKey(o, id)];
// my own contacts show as people, and Reminders has its own page
const canPin=(l, o)=>!!l && !l.archived && !l.builtIn && !(o===uid && l.type==='contacts');
// everything in My pocket that can be pinned: [{l, sh?, o}]
function pinnableHere(){
  return [...liveLists().filter(l=>canPin(l, uid)).map(l=>({l, o:uid})), ...(sharedHome ? sharedHome.rows : []).filter(r=>canPin(r.l, r.sh.o)).map(r=>({...r, o:r.sh.o}))];
}
const pinnedShown=()=>owner===uid ? pinnableHere().filter(x=>isPinned(x.o, x.l.id)).length : 0;   // elsewhere the server counts
function pinsChanged(){ if (!hasList()) return; if (homeView) renderHome(); else renderLists(); if ($('pinSheet')) renderPinSheet(); }
// true when it was done; the server has the last word on ten
function setPin(l, o, on, quiet){
  const k=pinKey(o, l.id), path='users/'+uid+'/home/pins';
  if (on===isPinned(o, l.id)) return true;
  if (on && pinnedShown()>=PINS_MAX){ setStatus(t('pinMax'), true); return false; }
  const before=pins; pins={...pins}; if (on) pins[k]=Date.now(); else delete pins[k];
  // perhaps full, but only the server knows which of them still show: say it once it has answered
  const unsure=on && owner!==uid && Object.keys(before).length>=PINS_MAX, say=()=>{ if (!quiet) setStatus(t(on ? 'pinDone' : 'pinUndone', {name:l.name})); };
  pinsChanged(); if (!unsure) say();
  serverAct('home.pin', {owner:o, list:l.id, on}, [{path, op:'merge', data:{p:{[k]:on ? Date.now() : removeField()}}}]).then(()=>{ if (unsure) say(); }).catch(err=>{
    if (on){ pins={...pins}; delete pins[k]; } else if (before[k]) pins={...pins, [k]:before[k]};
    pinsChanged();
    if (err && err.code==='too-many') setStatus(t('pinMax'), true); else handleWriteError(err);
  });
  return true;
}
function closePinSheet(){ const s=$('pinSheet'); if (s) s.remove(); document.removeEventListener('keydown', pinSheetKeys); const b=$('pinEdit')||$('homeViewBtn'); if (b) b.focus(); }
function pinSheetKeys(e){
  if (e.key!=='Escape') return; e.preventDefault();
  const i=$('pinSearch'); if (i && i.value){ i.value=''; i.oninput(); } else closePinSheet();
}
const PIN_KINDS=[['grpLists','list'], ['grpNotebooks','notes'], ['grpBudgets','budget'], ['grpSplits','split'], ['grpWeights','weight'], ['grpCollects','collect'], ['grpCircles','circle'], ['grpContacts','contacts'], ['grpReminders','reminders']];
let pinOrder=[];   // as it was when the sheet opened, so a row doesn't jump away under the finger
// v186: by kind, each with the pinned ones first, and a search box that stays on top with the count
function openPinSheet(){
  const at=x=>pins[pinKey(x.o, x.l.id)]||Infinity;
  pinOrder=pinnableHere().sort((a,b)=>at(a)===at(b) ? 0 : at(a)-at(b)).map(x=>pinKey(x.o, x.l.id));
  const wrap=el('div','sheet view-sheet pin-sheet'); wrap.id='pinSheet'; wrap.onclick=e=>{ if (e.target===wrap) closePinSheet(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','pinSheetTitle');
  const top=el('div','sheet-top'), h=el('h3',null,t('pinChoose')); h.id='pinSheetTitle';
  const done=el('button','vw-done',t('viewDone')); done.type='button'; done.id='pinDone'; done.onclick=closePinSheet;
  const sw=el('label','home-search'); sw.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  const i=document.createElement('input'); i.id='pinSearch'; i.type='search'; i.enterKeyHint='search'; i.autocomplete='off'; i.placeholder=t('searchLists'); i.setAttribute('aria-label',t('searchLists'));
  i.oninput=()=>{ box.scrollTop=0; renderPinSheet(); }; i.onkeydown=e=>{ if (e.key==='Enter'){ e.preventDefault(); i.blur(); } }; sw.appendChild(i);
  const sub=el('p','pin-sub'); sub.setAttribute('role','status');
  top.append(h, done, sw, sub); box.append(top, el('div','pin-body')); wrap.appendChild(box); document.body.appendChild(wrap);
  renderPinSheet(); document.addEventListener('keydown', pinSheetKeys); setTimeout(()=>{ const f=$('pinDone'); if (f && document.activeElement!==i) f.focus(); },50);
}
// only the count and the rows are drawn again: the search box keeps its text and the keyboard
function renderPinSheet(){
  const wrap=$('pinSheet'); if (!wrap) return;
  const box=wrap.querySelector('.box'), body=wrap.querySelector('.pin-body'), sub=wrap.querySelector('.pin-sub'), q=$('pinSearch').value.trim(), kept=box.scrollTop, focus=document.activeElement && document.activeElement.dataset.pin;
  const n=pinnedShown(), full=n>=PINS_MAX; sub.className='pin-sub'+(full?' full':''); sub.textContent=t('pinChooseSub',{n})+(full ? ' '+t('pinMax') : '');
  box.classList.toggle('searching', !!q); body.innerHTML='';
  const rank=new Map(pinOrder.map((k,i)=>[k,i])), at=x=>{ const r=rank.get(pinKey(x.o, x.l.id)); return r===undefined ? pinOrder.length : r; };
  const found=pinnableHere().filter(x=>!q || matches(x.l.name+' '+(x.l.description||'')+' '+(x.sh ? x.sh.name : ''), q)).sort((a,b)=>at(a)-at(b));
  for (const [key, k] of PIN_KINDS){
    const ls=found.filter(x=>KIND_GROUP(x.l)===key); if (!ls.length) continue;
    const g=el('div','pin-group'), lab=el('div','home-sublabel k-'+k); g.setAttribute('role','group'); g.setAttribute('aria-label',t(key));
    lab.append(filterIcon(k), el('span',null,t(key)), el('span','n',String(ls.length))); g.appendChild(lab);
    for (const x of ls){
      const on=isPinned(x.o, x.l.id), b=el('button','pin-row'+(on?' on':'')); b.type='button'; b.dataset.pin=pinKey(x.o, x.l.id);
      b.setAttribute('aria-pressed', String(on)); b.disabled=full && !on;
      const tx=el('span','pin-tx'), nm=el('b',null,x.l.name); nm.dir='auto'; tx.appendChild(nm); if (x.sh) tx.appendChild(el('small',null,t('sharedByName',{name:x.sh.name})));
      b.append(listIcon('span','home-em',x.l.emoji), tx); b.insertAdjacentHTML('beforeend','<span class="pin-ic">'+PIN_SVG+'</span>');
      b.onclick=()=>setPin(x.l, x.o, !on, true); g.appendChild(b);
    }
    body.appendChild(g);
  }
  if (!found.length) body.appendChild(el('div','empty',t('pinNone')));
  box.scrollTop=kept;
  if (focus){ const f=[...body.querySelectorAll('[data-pin]')].find(b=>b.dataset.pin===focus); if (f) f.focus({preventScroll:true}); }
}
// kept for callers that want the classic row
function homeRow(l, ed, sh){ return homeEntry(l, ed, sh, 'rows'); }
function renderHome(){
  $('addbar').classList.add('hidden');
  document.body.style.paddingBottom='calc(env(safe-area-inset-bottom) + 24px)';
  const main=$('main'); main.className='home-page';
  const keepFocus = document.activeElement && document.activeElement.id==='homeSearch';
  const caret = keepFocus ? document.activeElement.selectionStart : null;
  // the shelves keep their sideways scroll place when the page redraws
  const shelfScroll = {}; main.querySelectorAll('.home-shelf[data-k]').forEach(s=>{ shelfScroll[s.dataset.k]=s.scrollLeft; });
  main.innerHTML='';
  const ed = owner===uid;
  const op = sharedWithMe.find(x=>x.uid===owner);
  const V = getHomePrefs();
  loadHomeStats();
  const top=el('div','home-top');
  const hd=el('div','home-hd');
  hd.appendChild(el('h1','home-title', ed || !op ? t('myLists') : t('listsOf',{name:op.name})));
  // v94: archived lists, notebooks and budgets leave My pocket and wait under the "Archived" chip
  // the Reminders page has its own card at the top, not a row among the lists
  const all=liveLists().filter(l=>!l.builtIn), arch=archivedLists();
  if (ed) hd.appendChild(el('div','home-sub', t('homeTagline')));
  top.appendChild(hd);
  if (ed){
    const n=el('button','btn btn-primary home-new'); n.type='button'; n.id='homeNewBtn'; n.setAttribute('aria-haspopup','dialog');
    n.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    n.appendChild(el('span',null,t('newShort'))); n.setAttribute('aria-label',t('newAny')); n.onclick=openNewMenu; top.appendChild(n);
  }
  main.appendChild(top);
  // search: names, descriptions and what's inside (items, notes, budget entries); the View button sits beside it
  const srow=el('div','home-srow');
  const sw=el('label','home-search');
  sw.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  const i=document.createElement('input'); i.id='homeSearch'; i.type='search'; i.enterKeyHint='search'; i.autocomplete='off';
  i.placeholder=t('homeSearchPh'); i.setAttribute('aria-label',t('homeSearchPh')); i.value=homeQuery;
  i.oninput=()=>{ homeQuery=i.value; homePage=0; renderHome(); };
  i.onkeydown=e=>{ if (e.key==='Escape' && homeQuery){ e.preventDefault(); homeQuery=''; homePage=0; renderHome(); } if (e.key==='Enter'){ e.preventDefault(); const f=$('main').querySelector('.home-open, .ct-open'); if (f) f.click(); } };
  sw.appendChild(i);
  const vb=el('button','home-view-btn'); vb.type='button'; vb.id='homeViewBtn'; vb.dataset.layout=V.layout; vb.setAttribute('aria-haspopup','dialog');
  vb.setAttribute('aria-label',t('viewBtnAria',{layout:t(LAYOUT_TEXT[V.layout])})); vb.title=t('viewTitle');
  vb.innerHTML=layoutIcon(V.layout); vb.onclick=openViewSheet;
  srow.append(sw, vb);
  // nothing in the pocket yet (only the Reminders card): nothing to search or to lay out
  if (homeQuery || all.length || arch.length || (ed && sharedHome && sharedHome.rows.length)) main.appendChild(srow);
  // v181: my contacts show as the people themselves, not as a list to open
  const isPeople = l => ed && l.type==='contacts', books=all.filter(isPeople);
  const people=ed ? sortPeople(homePeople().filter(c=>!homeQuery || contactMatches(c, homeQuery))) : [];
  const ctGroups=ed ? contactGroups().filter(l=>!homeQuery || matches(l.name+' '+(l.description||''), homeQuery)) : [];
  const shown=all.filter(l=>!isPeople(l)).filter(l=>!homeQuery || matches(l.name+' '+(l.description||''), homeQuery) || homeHits(l, homeDocs(l), homeQuery).length);
  const groups=[['grpLists', isChecklist, 'list'], ['grpNotebooks', l=>l.type==='notes', 'notes'], ['grpBudgets', l=>l.type==='budget', 'budget'], ['grpSplits', l=>l.type==='split', 'split'], ['grpWeights', l=>l.type==='weight', 'weight'], ['grpReminders', l=>l.type==='reminders', 'reminders'], ['grpCollects', l=>l.type==='collect', 'collect'], ['grpCircles', l=>l.type==='circle', 'circle'], ['grpContacts', l=>l.type==='contacts', 'contacts']];
  // filter chips (All / Lists / Notebooks / Budgets), then each kind in its own card, 20 per page
  const f=el('div','home-filter'); f.setAttribute('role','tablist'); f.setAttribute('aria-label',t('homeFilterAria'));
  // in My pocket, what other people share with me comes last, in its own section
  if (ed) loadSharedHome();
  const shAll = ed && sharedHome ? sharedHome.rows.filter(({l,sh})=>!homeQuery || matches(l.name+' '+(l.description||'')+' '+sh.name, homeQuery) || homeHits(l, sh.docs, homeQuery).length) : [];
  const shRows = shAll.filter(r=>!r.l.archived), shArch = shAll.filter(r=>r.l.archived);
  const archShown = arch.filter(l=>!homeQuery || matches(l.name+' '+(l.description||''), homeQuery) || homeHits(l, homeDocs(l), homeQuery).length);
  const counts={all:people.length+shown.length+shRows.length, list:shown.filter(groups[0][1]).length, notes:shown.filter(groups[1][1]).length, budget:shown.filter(groups[2][1]).length, split:shown.filter(groups[3][1]).length, weight:shown.filter(groups[4][1]).length, reminders:shown.filter(groups[5][1]).length, collect:shown.filter(groups[6][1]).length, circle:shown.filter(groups[7][1]).length, contacts:people.length+shown.filter(groups[8][1]).length, shared:shRows.length, archived:archShown.length+shArch.length};
  if (homeFilter!=='all' && !counts[homeFilter] && !homeQuery && !(homeFilter==='contacts' && books.length)) homeFilter='all';
  for (const [k,key] of [['all','homeAll'], ['list','grpLists'], ['notes','grpNotebooks'], ['budget','grpBudgets'], ['split','grpSplits'], ['weight','grpWeights'], ['collect','grpCollects'], ['circle','grpCircles'], ['contacts','grpContacts'], ['reminders','grpReminders'], ['shared','grpShared'], ['archived','grpArchived']]){
    if (k!=='all' && !counts[k] && homeFilter!==k && !(k==='contacts' && ctGroups.length)) continue;
    const b=el('button','chip tile k-'+k+(homeFilter===k?' on':'')); b.type='button'; b.dataset.filter=k; b.setAttribute('role','tab'); b.setAttribute('aria-selected',homeFilter===k?'true':'false');
    b.append(filterIcon(k), el('span','lb',t(key)), document.createTextNode(' '), el('span','n',String(counts[k])));
    b.onclick=()=>{ homeFilter=k; homePage=0; renderHome(); }; f.appendChild(b);
  }
  main.appendChild(f);
  let ordered=[];
  for (const [key,test,k] of groups) if (homeFilter==='all' || homeFilter===k) for (const l of shown.filter(test)) ordered.push({l, key, k});
  if (homeFilter==='all' || homeFilter==='shared') for (const {l,sh} of shRows) ordered.push({l, sh, key:'grpShared', k:'shared'});
  if (homeFilter==='archived'){
    for (const l of archShown) ordered.push({l, key:'grpArchived', k:'archived'});
    for (const {l,sh} of shArch) ordered.push({l, sh, key:'grpArchived', k:'archived'});
  }
  const chosenPeople = ed && homeFilter==='contacts', withPeople = chosenPeople || (homeFilter==='all' && (people.length>0 || (!!homeQuery && ctGroups.length>0)));
  const peopleHere = () => homePeopleSection(main, people, chosenPeople || homeQuery ? ctGroups : [], chosenPeople, counts.contacts);
  // shelves need every kind side by side; with one kind chosen (or a search) they show as a grid
  const layout = V.layout==='shelves' && (homeFilter!=='all' || homeQuery) ? 'grid' : V.layout;
  for (const o of ordered){ const docs=o.sh ? o.sh.docs : homeDocs(o.l); o.changed=homeChanged(o.l, docs); o.todo=homeTodo(o.l, docs); o.spent=o.l.type==='budget' && docs ? budgetSummary(docs, null).total : -1; }
  const grouped = layout==='shelves' || (layout!=='recent' && V.group);
  // v185: under All the pinned ones come first, in the order they were pinned, whatever the layout and the order
  const pinAt=o=>ed && !o.l.archived ? pins[pinKey(o.sh ? o.sh.o : uid, o.l.id)]||0 : 0;
  let pinnedTop=[];
  if (homeFilter==='all' && ed){
    pinnedTop=ordered.filter(pinAt).sort((a,b)=>pinAt(a)-pinAt(b)).map(o=>({...o, k:'pinned', key:'grpPinned'}));
    if (pinnedTop.length) ordered=ordered.filter(o=>!pinAt(o));
  }
  // v184: what others share is grouped by kind too, under its own heading; one kind only needs no second heading
  const subN={};
  if (grouped && layout!=='shelves'){
    const sh=ordered.filter(o=>o.k==='shared');
    for (const o of sh){ o.sub=Math.max(0, groups.findIndex(g=>g[1](o.l))); subN[o.sub]=(subN[o.sub]||0)+1; }
    if (Object.keys(subN).length<2) for (const o of sh) delete o.sub;
  }
  if (layout!=='recent' && (grouped || homeFilter!=='all')){
    // each kind in its own order
    const rank=new Map(); ordered.forEach(o=>{ if (!rank.has(o.k)) rank.set(o.k, {n:rank.size, by:homeSorter(kindSort(o.k))}); });
    ordered.sort((a,b)=>{ const A=rank.get(a.k), B=rank.get(b.k); return A.n-B.n || (a.sub||0)-(b.sub||0) || (pinAt(b)?1:0)-(pinAt(a)?1:0) || (A.by ? A.by(a,b) : 0); });
  } else { const by=homeSorter(layout==='recent' ? 'changed' : V.sort); if (by) ordered.sort(by); }
  // the people take one place on the page: before what others share, or last when the kinds are mixed
  if (withPeople){ const at=grouped ? ordered.findIndex(o=>o.k==='shared') : -1; ordered.splice(at<0 ? ordered.length : at, 0, {people:true, k:'contacts', key:'grpContacts'}); }
  ordered=[...pinnedTop, ...ordered];
  // a heading counts what is under it; the tiles count everything
  const under={}; for (const o of ordered) under[o.k]=(under[o.k]||0)+1;
  const headN = k => homeFilter==='all' ? under[k]||0 : counts[k];
  const pinnedHead=()=>{ const lab=el('div','home-label k-pinned'), e=el('button','home-see',t('pinEdit')); e.type='button'; e.id='pinEdit'; e.setAttribute('aria-haspopup','dialog'); e.onclick=openPinSheet; lab.append(el('span',null,t('grpPinned')), el('span','n',String(pinnedTop.length)), e); return lab; };
  if (layout==='shelves'){
    // one sideways row per kind, "See all" picks that kind's chip
    let k0=null, shelf=null;
    for (const {l,key,k,sh,people:ppl} of ordered){
      if (k!==k0){
        if (shelf && ed && k0!=='shared' && k0!=='pinned') shelf.appendChild(homeShelfNew(k0));
        k0=k;
        if (ppl){ shelf=null; peopleHere(); continue; }
        if (k==='pinned'){ main.appendChild(pinnedHead()); shelf=el('div','home-shelf'); shelf.dataset.k=k; main.appendChild(shelf); shelf.appendChild(homeEntry(l, ed, sh, 'shelves', true)); continue; }
        const lab=el('div','home-label k-'+k); lab.append(el('span',null,t(key)), el('span','n',String(headN(k))));
        const see=el('button','home-see',t('homeSeeAll')); see.type='button'; see.dataset.filter=k; see.onclick=()=>{ homeFilter=k; homePage=0; renderHome(); window.scrollTo(0,0); };
        lab.appendChild(see); main.appendChild(lab);
        shelf=el('div','home-shelf'); shelf.dataset.k=k; main.appendChild(shelf);
      }
      shelf.appendChild(homeEntry(l, ed, sh, 'shelves', k==='pinned'));
    }
    if (shelf && ed && k0!=='shared' && k0!=='pinned') shelf.appendChild(homeShelfNew(k0));
    main.querySelectorAll('.home-shelf[data-k]').forEach(s=>{ if (shelfScroll[s.dataset.k]) s.scrollLeft=shelfScroll[s.dataset.k]; });
    if (!ordered.length) main.appendChild(el('div','empty',t(homeQuery ? 'noListMatches' : counts.archived ? 'allArchived' : 'noListMatches')));
    if (keepFocus){ const j=$('homeSearch'); if (j){ j.focus(); try{ j.setSelectionRange(caret,caret); }catch(e){} } }
    return;
  }
  // v170: one kind chosen: its heading stays on top in every layout (also when a search finds nothing), with a + that makes one of that kind
  // v178: and the way to sort them; what others share, and someone else's pocket, have the heading without the +
  const chosen = homeFilter==='shared' ? ['grpShared'] : groups.find(g=>g[2]===homeFilter && g[2]!=='reminders');
  if (chosen) main.appendChild(homeKindHead(homeFilter, chosen[0], counts[homeFilter], ed && homeFilter!=='shared'));
  const pages=Math.max(1, Math.ceil(ordered.length/HOME_PAGE_SIZE));
  if (homePage>=pages) homePage=pages-1;
  const from=homePage*HOME_PAGE_SIZE, page=ordered.slice(from, from+HOME_PAGE_SIZE);
  const boxCls = layout==='grid' ? 'home-grid' : layout==='cards' ? 'home-cards' : 'home-card'+(layout==='compact'?' compact':'');
  // section heading for each entry: its kind, or when it last changed (recent), or none (not grouped)
  const now=new Date(), today=new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const bucket=o=> o.changed>=today ? 'homeToday' : o.changed>=today-6*864e5 ? 'homeWeek' : 'homeEarlier';
  let card=null, cur, curSub;
  for (const o of page){
    if (o.people){ cur='people'; peopleHere(); continue; }
    const {l,key,k,sh}=o;
    const sec = k==='pinned' ? k : layout==='recent' ? bucket(o) : grouped || k==='archived' ? k : '-';
    if (sec!==cur || o.sub!==curSub){
      const same=sec===cur; cur=sec; curSub=o.sub;
      if (same){ /* the next kind of what others share: only its own heading, below */ }
      else if (k==='pinned') main.appendChild(pinnedHead());
      else if (layout==='recent'){ main.appendChild(el('div','home-day',t(sec))); }
      else if (sec!=='-' && k!=='archived' && !chosen){ const lab=el('div','home-label k-'+k); lab.append(el('span',null,t(key)), el('span','n',String(headN(k)))); main.appendChild(lab); }
      else if (sec==='-' && pinnedTop.length){ const lab=el('div','home-label k-rest'); lab.append(el('span',null,t('pinRest'))); main.appendChild(lab); }
      else if (k==='archived'){ const lab=el('div','home-label k-'+k); lab.append(el('span',null,t(key)), el('span','n',String(counts[k]))); const so=homeSortBtn(k, key, counts[k]); if (so) lab.appendChild(so); main.appendChild(lab); main.appendChild(el('p','home-arch-hint',t(ed ? 'archivedHint' : 'archivedHintShared'))); }
      if (o.sub!==undefined){ const g=groups[o.sub], h=el('div','home-sublabel k-'+g[2]); h.append(filterIcon(g[2]), el('span',null,t(g[0])), el('span','n',String(subN[o.sub]))); main.appendChild(h); }
      card=el('div',boxCls); if (!grouped && layout!=='recent') card.classList.add('flat'); main.appendChild(card);
    }
    card.appendChild(homeEntry(l, ed, sh, layout, k==='pinned'));
  }
  if (!page.length && !homeQuery && all.length===books.length && !arch.length && ed){
    // v128: only reminders so far: the way to make a first list, not "No lists match"
    const e=el('div','empty no-lists'); e.appendChild(el('div','nl-text',t('noListsTitle')));
    const b=el('button','btn btn-primary nl-create',t('createFirst')); b.type='button'; b.setAttribute('aria-haspopup','dialog'); b.onclick=openNewMenu; e.appendChild(b);
    main.appendChild(e);
  } else if (!page.length) main.appendChild(el('div','empty',t(homeQuery ? 'noListMatches' : homeFilter==='archived' ? 'archivedNone' : counts.archived ? 'allArchived' : 'noListMatches')));
  if (pages>1){
    const pg=el('nav','home-pager'); pg.setAttribute('aria-label',t('homePagerAria'));
    const prev=el('button','btn home-prev',t('pagePrev')); prev.type='button'; prev.disabled=homePage===0;
    prev.onclick=()=>{ homePage--; renderHome(); window.scrollTo(0,0); };
    const next=el('button','btn home-next',t('pageNext')); next.type='button'; next.disabled=homePage>=pages-1;
    next.onclick=()=>{ homePage++; renderHome(); window.scrollTo(0,0); };
    pg.append(prev, el('span','home-range',t('pageRange',{from:from+1, to:from+page.length, n:ordered.length})), next);
    main.appendChild(pg);
  }
  if (keepFocus){ const j=$('homeSearch'); if (j){ j.focus(); try{ j.setSelectionRange(caret,caret); }catch(e){} } }
}
// the home filter tiles: a line icon per kind, drawn in the kind's colour by CSS (currentColor)
const FILTER_ICONS={
  all:'<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  list:'<path d="M4 7l2 2 3-3M4 15l2 2 3-3M13 8h7M13 16h7"/>',
  notes:'<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6zM9 3v18M12 8h4M12 12h4"/>',
  budget:'<path d="M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2 2 2 0 0 1 2-2h11v4"/><circle cx="16" cy="14.5" r="1.2"/>',
  split:'<path d="M12 3v6M12 9l-6 6v6M12 9l6 6v6"/>',
  weight:'<path d="M5 20h14l-2-11H7zM9 9a3 3 0 0 1 6 0"/>',
  collect:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  circle:'<path d="M19.5 9A8 8 0 0 0 5 8M4.5 15A8 8 0 0 0 19 16M5 4v4h4M19 20v-4h-4"/><circle cx="12" cy="12" r="2.5"/>',
  contacts:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="1.8"/><path d="M5.5 15.5a3 3 0 0 1 6 0M14.5 10h3.5M14.5 14h3.5"/>',
  reminders:'<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  shared:'<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/>',
  archived:'<path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/>'
};
function filterIcon(k){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('class','fi'); s.setAttribute('viewBox','0 0 24 24'); s.setAttribute('aria-hidden','true');
  s.innerHTML=FILTER_ICONS[k]||''; return s;
}
const newOfKind = k => k==='contacts' ? newContact() : openListSheet(null, k==='list' ? null : k);
// the dashed "+ New" tile at the end of a shelf makes one of that kind
function homeShelfNew(k){
  const b=el('button','home-shelf-new'); b.type='button'; b.dataset.kind=k;
  b.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  b.appendChild(el('span',null,t('newShort'))); b.setAttribute('aria-label',t('newAny'));
  b.onclick=()=>newOfKind(k);
  return b;
}
// the heading of the chosen kind: its name, how many, how they are sorted, and + to make one more without going through + New
const KIND_NEW={list:'newListTitle', notes:'newNotebookTitle', budget:'newBudgetTitle', split:'newSplitTitle', weight:'newWeightTitle', collect:'newCollectTitle', circle:'newCircleTitle', contacts:'ctAdd'};
function homeKindHead(k, key, n, add){
  const lab=el('div','home-label has-add k-'+k); lab.append(el('span',null,t(key)), el('span','n',String(n)));
  const so=homeSortBtn(k, key, n); if (so) lab.appendChild(so);
  if (!add) return lab;
  const b=el('button','home-kind-add'); b.type='button'; b.id='homeKindAdd'; b.dataset.kind=k; b.setAttribute('aria-haspopup','dialog'); b.setAttribute('aria-label',t(KIND_NEW[k])); b.title=t(KIND_NEW[k]);
  b.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  b.onclick=()=>newOfKind(k);
  lab.appendChild(b); return lab;
}
// v82: when the lists on screen are someone else's, say so plainly under the people row
function renderOwnerStrip(){
  const s=$('ownerStrip'); if (!s) return;
  const op = owner!==uid ? sharedWithMe.find(x=>x.uid===owner) : null;
  s.classList.toggle('hidden', !op); s.innerHTML='';
  if (!op) return;
  const av=el('span','av',initialsOf(op.name)); av.style.background=avatarColor(op.uid); av.setAttribute('aria-hidden','true');
  const tx=el('span','os-t');
  const b=el('b',null,t('sharedByName',{name:op.name})); b.dir='auto';
  const home = homeView && hasList(), cur=allLists().find(l=>l.id===listId);
  tx.append(b, el('small',null, home ? t('sharedByHome',{name:op.name}) : t('sharedByList',{name:op.name})));
  s.append(av, tx);
  if (!home && cur){ const r=myRoleOn(owner,cur.id); s.appendChild(el('span','tag'+(r==='view'?'':' tag-edit'), t(r==='view'?'viewOnly':'canEditShort'))); }
}

function renderLists(){
  renderListDesc(); renderOwnerStrip();
  const box=$('listbar'); if(!box) return; box.innerHTML='';
  const ed = owner===uid;   // only the owner creates, edits or deletes lists
  const all = allLists();
  if (!all.length){ box.classList.add('hidden'); return; }   // nothing yet: the big "Create" button is the way in
  box.classList.remove('hidden');
  if (homeView && hasList()){ box.classList.add('hidden'); return; }   // the home page shows them all itself
  const back=el('button','ltab home-back'); back.type='button'; back.id='homeBtn'; back.setAttribute('aria-label',t('allLists'));
  back.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
  back.onclick=goHome; box.appendChild(back);
  // v81: one switcher instead of a row of tabs that scrolls sideways: it shows the open list, its kind and
  // what's left; a tap opens "All lists" (every list, notebook and budget, with a search box)
  const cur = all.find(l=>l.id===listId);
  const sw = el('button','ltab ls-switch'+(cur?' on':'')); sw.type='button'; sw.id='listSearchBtn';
  sw.setAttribute('aria-haspopup','dialog'); sw.setAttribute('aria-label', t('allLists')+(cur?': '+cur.name:''));
  if (cur){ sw.dataset.list=cur.id; if (cur.createdAt) sw.title=fmtCreated(cur.createdAt); }
  const tx = el('span','sw-t');
  tx.append(el('span','ln', cur ? cur.name : t('allLists')), el('small','sw-sub',''));
  if (cur && !ed && !cur.archived && myRoleOn(owner,cur.id)==='view') tx.lastChild.before(el('span','tag',t('viewOnly')));
  if (cur && cur.archived) tx.lastChild.before(el('span','tag tag-archived',t('archivedTag')));
  sw.append(listIcon('span','em', cur ? cur.emoji : '📋'), tx, el('span','ls-n',String(liveLists().length || all.length)), el('span','sw-chev','▾'));
  sw.onclick=openListPicker;
  box.appendChild(sw);
  if (cur && ed && !cur.builtIn){
    const e=document.createElement('button'); e.type='button'; e.className='ltab-edit'; e.id='editListBtn';
    e.setAttribute('aria-label', t('editListAria',{name:cur.name})); e.innerHTML=ICON.pencil;
    e.onclick=()=>openListSheet(cur); box.appendChild(e);
  }
  // v187: one's own have it here too, beside the ✎ (v185: only something shared with me)
  if (cur && canPin(cur, owner)){
    const on=isPinned(owner, cur.id), e=el('button','ltab-edit ltab-pin'+(on?' on':'')); e.type='button'; e.id='pinListBtn'; e.setAttribute('aria-pressed', String(on));
    e.setAttribute('aria-label', t(on ? 'pinOffAria' : 'pinAria',{name:cur.name})); e.title=t(on ? 'pinOff' : 'pinTop'); e.innerHTML=PIN_SVG;
    e.onclick=()=>setPin(cur, owner, !isPinned(owner, cur.id)); box.appendChild(e);
  }
  if (ed){
    const n=el('button','ltab new'); n.type='button'; n.id='newBtn'; n.setAttribute('aria-haspopup','dialog'); n.setAttribute('aria-label',t('newAny')); n.title=t('newAny');
    n.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    n.onclick=openNewMenu; box.appendChild(n);
  }
  updateSwitchSub();
}

// ---- create / rename / delete a list ----
const LIST_ICONS = ['🛒','✅','🧳','📝','🎉','💊','🏠','🍖','🧺','🎁','🌙','🏖️','👶','🧹','📦','💰','💳','🤝','scale','⏰','💵','🪙','📇'];
let listSheet=null;
let templates=[];   // my saved list templates [{id, name, emoji, type, n}]
// keep a list's items as a template (same name: the template is replaced)
function saveTemplate(){
  const S=listSheet; if(!S||!S.edit) return;
  const name=(($('lName')||{}).value||S.edit.name||'').trim().slice(0,40) || S.edit.name;
  const same=templates.find(x=>nameKey(x.name)===nameKey(name));
  const id = same ? same.id : doc(collection('users/'+uid+'/templates')).id;
  if (![...items.values()].length){ S.err=t('tplEmpty'); return renderListSheet(); }
  closeListSheet();
  serverAct('template.save', {owner, list:listId, id, name}, []).then(r=>setStatus(t('tplSaved',{name}))).catch(err=>{
    setStatus(err && err.code==='too-many' ? t('tplTooMany') : err && err.code==='empty' ? t('tplEmpty') : t('errSave'), true);
  });
}
function deleteTemplate(id){
  templates=templates.filter(x=>x.id!==id);
  if (listSheet && listSheet.template===id) listSheet.template=null;
  renderListSheet();
  change('template.delete', {id}, [{path:'users/'+uid+'/templates/all', op:'merge', data:{t:{[id]:removeField()}}}]);
}
function closeListSheet(){ listSheet=null; const s=$('listSheet'); if(s) s.remove(); }
// "+ New": one button for both kinds, then the person picks a list (items to tick) or a notebook (notes)
function closeNewMenu(){ const s=$('newSheet'); if(s) s.remove(); document.removeEventListener('keydown', newMenuKeys); }
function newMenuKeys(e){ if(e.key==='Escape') closeNewMenu(); }
function openNewMenu(){
  if(owner!==uid) return viewOnly();
  closeNewMenu();
  const wrap=el('div','sheet new-sheet'); wrap.id='newSheet'; wrap.onclick=e=>{ if(e.target===wrap) closeNewMenu(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','newSheetTitle');
  const h=el('h3',null,t('newWhat')); h.id='newSheetTitle'; box.appendChild(h);
  for (const [id, kind, icon, title, desc] of [['newListBtn', null, '📋', 'newKindList', 'newKindListDesc'], ['newNotebookBtn', 'notes', '🗒️', 'newKindNotebook', 'newKindNotebookDesc'], ['newBudgetBtn', 'budget', '💰', 'newKindBudget', 'newKindBudgetDesc'], ['newSplitBtn', 'split', '🤝', 'newKindSplit', 'newKindSplitDesc'], ['newWeightBtn', 'weight', 'scale', 'newKindWeight', 'newKindWeightDesc'], ['newCollectBtn', 'collect', '💵', 'newKindCollect', 'newKindCollectDesc'], ['newCircleBtn', 'circle', '🪙', 'newKindCircle', 'newKindCircleDesc'], ['newContactsBtn', 'contacts', '📇', 'newKindContacts', 'newKindContactsDesc'], ['newReminderBtn', 'reminder', '⏰', 'newKindReminder', 'newKindReminderDesc']]){
    const b=el('button','new-opt'); b.type='button'; b.id=id;
    const tx=el('span','no-tx'); tx.append(el('b',null,t(title)), el('small',null,t(desc)));
    b.append(listIcon('span','no-ic',icon), tx, el('span','chev','›'));
    // a reminder isn't a list: it goes straight onto the Reminders page; a contact's form opens straight away too
    b.onclick=()=>{ closeNewMenu(); if (kind==='reminder') newReminder(); else if (kind==='contacts') newContact(); else openListSheet(null, kind); };
    box.appendChild(b);
  }
  const c=el('button','btn new-cancel',t('cancel')); c.type='button'; c.onclick=closeNewMenu; box.appendChild(c);
  wrap.appendChild(box); document.body.appendChild(wrap);
  document.addEventListener('keydown', newMenuKeys);
  setTimeout(()=>{ const f=$('newListBtn'); if(f) f.focus(); },50);
}
// lists and notebooks (lists of notes) are made from separate buttons; kind 'notes' opens the notebook version
function openListSheet(l, kind){
  if(owner!==uid) return viewOnly();
  const k = l ? (l.type==='notes' || l.type==='budget' || l.type==='split' || l.type==='weight' || l.type==='collect' || l.type==='circle' || l.type==='contacts' || l.type==='reminders' ? l.type : null) : kind;
  const nb = k==='notes', bud = k==='budget', spl = k==='split', wgt = k==='weight', col = k==='collect', cir = k==='circle', con = k==='contacts', rem = k==='reminders';
  listSheet={edit:l, notes:nb, budget:bud, split:spl, weight:wgt, collect:col, circle:cir, contacts:con, every:l&&CIRCLE_EVERY.includes(l.every)?l.every:'month', startDay:l&&l.startDay?l.startDay:dayKey(Date.now()), reminders:rem, goalAmt:l&&col&&l.goal?String(l.goal):'', each:l&&l.each?String(l.each):'', aim:l&&l.aim==='gain'?'gain':(l&&!l.aim&&l.goal&&l.start&&l.goal>l.start?'gain':'lose'), unit:l&&l.unit==='lb'?'lb':'kg', start:l&&l.start?String(l.start):'', goal:l&&l.goal?String(l.goal):'', name:l?l.name:'', emoji:l?l.emoji:(nb?TYPES.notes.icon:bud?TYPES.budget.icon:spl?TYPES.split.icon:wgt?TYPES.weight.icon:col?TYPES.collect.icon:cir?TYPES.circle.icon:con?TYPES.contacts.icon:rem?TYPES.reminders.icon:'🛒'), desc:l?(l.description||''):'', type:k||(l&&TYPES[l.type]?l.type:'shopping'), iconTouched:!!l, confirm:false, err:'',
    limit:l&&l.limit?String(l.limit):'', currency:l?(l.currency||''):''};
  renderListSheet();
  if (!l) focusFirst('lName', 150);
}
function renderListSheet(){
  if(!listSheet) return;
  const S=listSheet;
  let wrap=$('listSheet');
  if (wrap){ const i=$('lName'); if(i) S.name=i.value; const d=$('lDesc'); if(d) S.desc=d.value; const lm=$('lLimit'); if(lm) S.limit=lm.value; const cu=$('lCurrency'); if(cu) S.currency=cu.value; const ws=$('lStart'); if(ws) S.start=ws.value; const wg=$('lGoal'); if(wg) S.goal=wg.value; if(S.circle){ S.each=($('lEach')||{}).value||''; S.startDay=($('lStartDay')||{}).value||''; } }
  else { wrap=el('div','sheet list-sheet'); wrap.id='listSheet'; wrap.onclick=e=>{ if(e.target===wrap) closeListSheet(); }; document.body.appendChild(wrap); }
  const kept=wrap.firstChild ? wrap.firstChild.scrollTop : 0;   // choosing a chip or an icon draws the form again: stay at the same place
  wrap.innerHTML='';
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
  const K = S.reminders ? 'Reminders' : S.collect ? 'Collect' : S.circle ? 'Circle' : S.contacts ? 'Contacts' : S.weight ? 'Weight' : S.split ? 'Split' : S.budget ? 'Budget' : S.notes ? 'Notebook' : 'List';   // which words: newBudgetTitle, editNotebookTitle, …
  box.appendChild(el('h3',null,t((S.edit?'edit':'new')+K+'Title')));
  if(!S.edit) box.appendChild(el('p','sub',t('new'+K+'Sub')));
  if(S.edit && S.edit.createdAt) box.appendChild(el('p','sub created-on','📅 '+fmtCreated(S.edit.createdAt)));
  // a new list can start from one of my templates
  if (!S.edit && !S.notes && !S.budget && !S.split && !S.weight && !S.collect && !S.circle && !S.contacts && !S.reminders && templates.length){
    box.appendChild(el('label',null,t('tplStart')));
    const tp=el('div','chips tpl-pick');
    const none=el('button','chip'+(!S.template?' on':''),t('tplNone')); none.type='button'; none.onclick=()=>{ S.template=null; renderListSheet(); }; tp.appendChild(none);
    for (const x of templates){
      const b=el('button','chip'+(S.template===x.id?' on':''),iconText(x.emoji)+' '+x.name+' · '+x.n); b.type='button'; b.dataset.tpl=x.id;
      b.onclick=()=>{ S.template=x.id; S.type=x.type; if(!S.iconTouched) S.emoji=x.emoji; const i=$('lName'); if (i && !i.value.trim()){ i.value=x.name; S.name=x.name; } renderListSheet(); };
      tp.appendChild(b);
    }
    box.appendChild(tp);
    if (S.template){ const d=el('button','link-btn tpl-del',t('tplDelete')); d.type='button'; d.onclick=()=>deleteTemplate(S.template); box.appendChild(d); }
  }
  // a notebook has no list type: notes are their own kind, never one of the checklist types
  if (!S.notes && !S.budget && !S.split && !S.weight && !S.collect && !S.circle && !S.contacts && !S.reminders){
    box.appendChild(el('label',null,tl('listType')));
    const types=el('div','chips type-pick');
    for (const ty of CHECKLIST_TYPES){ const b=el('button','chip'+(ty===S.type?' on':''),TYPES[ty].e+' '+tl('type_'+ty)); b.type='button'; b.dataset.type=ty;
      b.onclick=()=>{ S.type=ty; if(!S.iconTouched) S.emoji=TYPES[ty].icon; renderListSheet(); }; types.appendChild(b); }
    box.appendChild(types);
  }
  const nk = S.reminders ? 'remindersName' : S.collect ? 'collectName' : S.circle ? 'circleName' : S.contacts ? 'contactsName' : S.weight ? 'weightName' : S.split ? 'splitName' : S.budget ? 'budgetName' : S.notes ? 'notebookName' : 'listName';
  const lb=el('label',null,t(nk)); lb.htmlFor='lName'; box.appendChild(lb);
  const inp=document.createElement('input'); inp.id='lName'; inp.maxLength=40; inp.value=S.name; inp.placeholder=t(nk+'Ph'); inp.autocomplete='off'; inp.enterKeyHint='done';
  inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveList(); } };
  box.appendChild(inp);
  // a budget: how much may be spent (optional) and the currency shown after amounts
  // split costs: only the currency
  if (S.budget || S.split){
    const two=el('div','budget-fields');
    for (const [id, lk, val, mode, max] of [['lLimit','budgetLimit',S.limit,'decimal',16], ['lCurrency','budgetCurrency',S.currency,'text',6]].filter(f=>S.budget || f[0]!=='lLimit')){
      const f=el('div','bf'); const l2=el('label',null,t(lk)); l2.htmlFor=id;
      const i2=document.createElement('input'); i2.id=id; i2.value=mode==='decimal' ? amountIn(val) : val; i2.maxLength=max; i2.inputMode=mode; i2.placeholder=t(lk+'Ph'); i2.autocomplete='off';
      if (mode==='decimal') amountBox(i2);
      i2.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveList(); } };
      f.append(l2, i2); two.appendChild(f);
    }
    box.appendChild(two);
  }
  // collect money: the total to collect and the amount asked of each person (both optional), and the currency
  if (S.collect){
    const two=el('div','budget-fields collect-fields');
    for (const [id, lk, val, mode, max] of [['lGoalAmt','cGoalLabel',S.goalAmt,'decimal',16], ['lEach','cEachLabel',S.each,'decimal',16], ['lCurrency','budgetCurrency',S.currency,'text',6]]){
      const f=el('div','bf'); const l2=el('label',null,t(lk)); l2.htmlFor=id;
      const i2=document.createElement('input'); i2.id=id; i2.value=mode==='decimal' ? amountIn(val) : val; i2.maxLength=max; i2.inputMode=mode; i2.placeholder=t(lk+'Ph'); i2.autocomplete='off';
      if (mode==='decimal') amountBox(i2);
      i2.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveList(); } };
      f.append(l2, i2); two.appendChild(f);
    }
    box.appendChild(two);
  }
  // a savings circle: what each person pays every round, the currency, how often and the first round's day
  if (S.circle){
    const two=el('div','budget-fields');
    const begun=!!(S.edit && S.edit.startedAt);   // the amount is fixed once the circle has started
    for (const [id, lk, val, mode, max] of [['lEach','ciEachLabel',S.each,'decimal',16], ['lCurrency','budgetCurrency',S.currency,'text',6]]){
      const f=el('div','bf'); const l2=el('label',null,t(lk)); l2.htmlFor=id;
      const i2=document.createElement('input'); i2.id=id; i2.value=mode==='decimal' ? amountIn(val) : val; i2.maxLength=max; i2.inputMode=mode; i2.placeholder=t(lk+'Ph'); i2.autocomplete='off';
      if (mode==='decimal'){ amountBox(i2); i2.disabled=begun; }
      i2.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveList(); } };
      f.append(l2, i2); two.appendChild(f);
    }
    box.appendChild(two);
    if (begun) box.appendChild(el('p','sub bf-note',t('ciAmountFixed')));
    box.appendChild(el('label',null,t('ciEveryLabel')));
    const ev=el('div','chips every-pick');
    for (const v of CIRCLE_EVERY){ const b=el('button','chip'+(S.every===v?' on':''),t('ciEvery_'+v)); b.type='button'; b.dataset.every=v; b.setAttribute('aria-pressed',String(S.every===v)); b.onclick=()=>{ S.every=v; renderListSheet(); }; ev.appendChild(b); }
    box.appendChild(ev);
    const sl=el('label',null,t('ciStartLabel')); sl.htmlFor='lStartDay'; box.appendChild(sl);
    const sd=document.createElement('input'); sd.id='lStartDay'; sd.type='date'; sd.value=S.startDay; const db=el('div','date-box'); db.appendChild(sd); box.appendChild(db);
  }
  // a weight tracker: kg or lb, where it starts and (optionally) the goal
  if (S.weight){
    box.appendChild(el('label',null,t('wAim')));
    const ap=el('div','chips aim-pick');
    for (const a of ['lose','gain']){ const b=el('button','chip'+(S.aim===a?' on':''),t(a==='lose'?'wAimLose':'wAimGain')); b.type='button'; b.dataset.aim=a; b.onclick=()=>{ S.aim=a; S.err=''; renderListSheet(); }; ap.appendChild(b); }
    box.appendChild(ap);
    box.appendChild(el('label',null,t('wUnit')));
    const up=el('div','chips unit-pick');
    for (const u of ['kg','lb']){ const b=el('button','chip'+(S.unit===u?' on':''),t(u==='kg'?'wKg':'wLb')); b.type='button'; b.dataset.unit=u; b.onclick=()=>{ S.unit=u; renderListSheet(); }; up.appendChild(b); }
    box.appendChild(up);
    const two=el('div','budget-fields');
    for (const [id, lk, val] of [['lStart','wStartLabel',S.start], ['lGoal','wGoalLabel',S.goal]]){
      const f=el('div','bf'); const l2=el('label',null,t(lk)); l2.htmlFor=id;
      const i2=document.createElement('input'); i2.id=id; i2.value=val; i2.maxLength=8; i2.inputMode='decimal'; i2.placeholder=t(id==='lStart'?'wStartPh':(S.aim==='gain'?'wGoalPhGain':'wGoalPh')); i2.autocomplete='off';
      i2.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveList(); } };
      f.append(l2, i2); two.appendChild(f);
    }
    box.appendChild(two);
  }
  const dl=el('label',null,t('listDesc')); dl.htmlFor='lDesc'; box.appendChild(dl);
  const ta=document.createElement('textarea'); ta.id='lDesc'; ta.maxLength=120; ta.rows=2; ta.value=S.desc||''; ta.placeholder=t(S.weight ? 'wDescPh' : S.collect ? 'cDescPh' : S.circle ? 'ciDescPh' : S.contacts ? 'ctDescPh' : 'listDescPh');
  box.appendChild(ta);
  box.appendChild(el('label',null,t('listIcon')));
  const icons=el('div','chips icon-pick');
  for (const ic of LIST_ICONS){ const b=listIcon('button','chip'+(ic===S.emoji?' on':''),ic); b.type='button'; b.onclick=()=>{ S.emoji=ic; S.iconTouched=true; renderListSheet(); }; icons.appendChild(b); }
  box.appendChild(icons);
  if (S.err) box.appendChild(el('div','lerr',S.err));
  if (S.confirm){
    const c=el('div','confirm list-confirm'); c.appendChild(el('div',null,t('confirmDelete'+K,{name:S.edit.name})));
    const r=el('div','row2');
    const no=el('button','btn',t('cancel')); no.type='button'; no.onclick=()=>{ S.confirm=false; renderListSheet(); };
    const yes=el('button','btn btn-danger-solid',t('delete'+K)); yes.type='button'; yes.id='lDelYes'; yes.onclick=()=>deleteList(S.edit);
    r.append(no,yes); c.appendChild(r); box.appendChild(c);
  } else {
    if (S.edit && !S.notes && !S.budget && !S.split && !S.weight && !S.collect && !S.circle && !S.contacts && !S.reminders){ const tb=el('button','btn tpl-save','📑 '+t('tplSave')); tb.type='button'; tb.id='lTplSave'; tb.onclick=saveTemplate; box.appendChild(tb); }
    const row=el('div','row');
    if (S.edit && myRoleOn(owner)==='owner'){ const d=el('button','danger',t('delete')); d.type='button'; d.id='lDel'; d.onclick=()=>{ S.name=$('lName').value; S.confirm=true; renderListSheet(); }; row.appendChild(d); }
    if (S.edit && canPin(S.edit, owner)){
      const on=isPinned(owner, S.edit.id), b=el('button','pin-btn'+(on?' on':'')); b.type='button'; b.id='lPin'; b.setAttribute('aria-pressed', String(on)); b.innerHTML=PIN_SVG; b.appendChild(el('span',null,t(on ? 'pinOff' : 'pinTop')));
      b.onclick=()=>{ const l=S.edit; closeListSheet(); setPin(l, owner, !on); }; box.appendChild(b);
    }
    // v94: put it away without deleting anything (or bring it back)
    if (S.edit && owner===uid){
      const arc=!!S.edit.archived, a=el('button','archive-btn'+(arc?' restore':''), t(arc ? 'restore' : 'archive')); a.type='button'; a.id='lArchive';
      a.title=t(arc ? 'restoreAria' : 'archiveAria', {name:S.edit.name});
      a.onclick=()=>{ const l=S.edit; closeListSheet(); archiveList(l, !arc); }; box.appendChild(a);
    }
    const c=el('button',null,t('cancel')); c.type='button'; c.onclick=closeListSheet;
    const ok=el('button','primary',S.edit?t('save'):t('create')); ok.type='button'; ok.id='lSave'; ok.onclick=saveList;
    row.append(c,ok); box.appendChild(row);
  }
  wrap.appendChild(box); if (kept) box.scrollTop=kept;
}
function saveList(){
  const S=listSheet; if(!S) return;
  const name=($('lName').value||'').trim().slice(0,40);
  const description=(($('lDesc')||{}).value||'').trim().slice(0,120);
  if(!name){ S.err=t('enterListName'); return renderListSheet(); }
  // a budget's limit: empty for none, otherwise a number above 0
  let extra={};
  if (S.budget){
    const raw=(($('lLimit')||{}).value||'').trim(), lim = raw ? parseAmount(raw) : null;
    if (raw && !(lim>0)){ S.limit=raw; S.err=t('badLimit'); return renderListSheet(); }
    extra={limit:lim, currency:(($('lCurrency')||{}).value||'').trim().slice(0,6)};
  }
  if (S.split) extra={currency:(($('lCurrency')||{}).value||'').trim().slice(0,6)};
  if (S.collect){
    const rg=(($('lGoalAmt')||{}).value||'').trim(), re=(($('lEach')||{}).value||'').trim();
    const goal = rg ? parseAmount(rg) : null, each = re ? parseAmount(re) : null;
    S.goalAmt=rg; S.each=re; S.currency=(($('lCurrency')||{}).value||'');
    if ((rg && !(goal>0)) || (re && !(each>0))){ S.err=t('cBadAmount'); return renderListSheet(); }
    extra={goal, each, currency:S.currency.trim().slice(0,6)};
  }
  if (S.circle){
    const each=S.edit && S.edit.startedAt ? S.edit.each : parseAmount((($('lEach')||{}).value||'').trim());
    S.currency=(($('lCurrency')||{}).value||''); S.startDay=(($('lStartDay')||{}).value||'');
    if (!(each>0)){ S.err=t('ciNeedEach'); return renderListSheet(); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(S.startDay)){ S.err=t('ciNeedDay'); return renderListSheet(); }
    extra={each, currency:S.currency.trim().slice(0,6), every:S.every, startDay:S.startDay};
  }
  if (S.weight){
    const rs=(($('lStart')||{}).value||'').trim(), rg=(($('lGoal')||{}).value||'').trim();
    const start = rs ? parseWeight(rs) : null, goal = rg ? parseWeight(rg) : null;
    if ((rs && start===null) || (rg && goal===null)){ S.start=rs; S.goal=rg; S.err=t('wBadWeight'); return renderListSheet(); }
    if (!goalFits(start, goal, S.aim)){ S.start=rs; S.goal=rg; S.err=t(S.aim==='gain' ? 'wGoalAbove' : 'wGoalBelow'); return renderListSheet(); }
    extra={unit:S.unit, start, goal, aim:S.aim};
  }
  // no two of my lists or notebooks share a name (the server checks this too)
  const selfId = S.edit ? S.edit.id : null;
  if (allLists().some(l=>l.id!==selfId && nameKey(l.name)===nameKey(name))){ S.err=t('dupListName',{name}); return renderListSheet(); }
  const o=owner;
  if (S.edit && S.edit.id==='main'){
    const stored = (name===t('mainList') || name===mainEntry().name && !mainInfo.name) ? '' : name;
    mainInfo={...mainInfo, name:stored, emoji:S.emoji, description, type:S.type};
    change('list.update', {id:'main', name:stored, emoji:S.emoji, description, type:S.type}, [{path:'ulists/'+o+'/lists/main', op:'merge', data:{name:stored, emoji:S.emoji, description, type:S.type, main:true}}]);
    closeListSheet(); renderLists(); updateTitle(); renderCatPick(); render(); return;
  }
  if (S.edit){
    const id=S.edit.id;
    lists=lists.map(l=>l.id===id?{...l,name,emoji:S.emoji,description,type:S.type,...extra}:l);
    change('list.update', {id, name, emoji:S.emoji, description, type:S.type, ...extra}, [{path:'ulists/'+o+'/lists/'+id, op:'merge', data:{name, emoji:S.emoji, description, type:S.type, ...extra}}]);
    closeListSheet(); renderLists(); updateTitle(); renderCatPick(); render(); return;
  }
  const ref=doc(collection('ulists/'+o+'/lists'));
  const data={name, emoji:S.emoji, description, type:S.type, ...extra, createdAt:Date.now(), createdBy:me||null};
  pendingLists.add(ref.id);
  const tplArg = S.template && !S.notes && !S.budget && !S.split && !S.weight && !S.collect && !S.circle && !S.contacts && !S.reminders ? {template:S.template} : {};
  serverAct('list.create', {id:ref.id, name, emoji:S.emoji, description, type:S.type, ...extra, ...tplArg}, [{path:ref.path, op:'set', data}]).catch(err=>{ pendingLists.delete(ref.id); handleWriteError(err); });
  // the list's own listener may have shown it already (the change shows at once): don't add it twice
  lists=[...lists.filter(l=>l.id!==ref.id),{id:ref.id,...data}];
  closeListSheet();
  mode='plan'; try{localStorage.setItem('listsMode',mode)}catch(e){}
  homeView=false;   // a new list opens straight away, wherever it was made from
  openList(o, ref.id);
  setStatus(t(S.type==='notes' ? 'notesListCreated' : S.type==='budget' ? 'budgetCreated' : S.type==='split' ? 'splitCreated' : S.type==='weight' ? 'weightCreated' : S.type==='collect' ? 'collectCreated' : S.type==='circle' ? 'circleCreated' : S.type==='reminders' ? 'remindersCreated' : 'listCreated',{name})); readyHint=true;
}
// v94: archive (on=true) or restore a list, notebook or budget. Nothing in it is deleted; while archived it
// waits under "Archived" in My pocket, for the people it is shared with too, and nobody can change it.
function archiveList(l, on){
  if (owner!==uid || !l) return;
  const o=owner, at=Date.now(), K=kindK(l.type);
  const patch = on ? {archived:true, archivedAt:at} : {archived:false, archivedAt:0};
  if (l.id==='main') mainInfo={...mainInfo, ...patch}; else lists=lists.map(x=>x.id===l.id ? {...x, ...patch} : x);
  if (homeStats) homeStats.at=0;
  const ref='ulists/'+o+'/lists/'+l.id;
  change('list.archive', {id:l.id, archived:on}, [{path:ref, op:'merge', data: on ? {archived:true, archivedAt:at, archivedBy:me||null} : {archived:removeField(), archivedAt:removeField(), archivedBy:removeField()}}]);
  if (on){
    // it leaves My pocket: go back there (it was probably open) and say where it went
    if (!homeView) goHome(); else { renderLists(); render(); }
    setStatus(t('archived'+K, {name:l.name}));
  } else {
    if (homeView){ if (!archivedLists().length) homeFilter='all'; renderLists(); render(); } else { renderLists(); updateTitle(); render(); }
    setStatus(t('restored'+K, {name:l.name}));
  }
}
function deleteList(l){
  if (myRoleOn(owner)!=='owner' || !l) return;
  const o=owner, isMain=l.id==='main';
  closeListSheet();
  if (isMain) mainInfo={...mainInfo, deleted:true}; else lists=lists.filter(x=>x.id!==l.id);
  openList(o, firstListId()); goHome();
  setStatus(t(l.type==='notes' ? 'notebookDeleted' : l.type==='budget' ? 'budgetDeleted' : l.type==='split' ? 'splitDeleted' : l.type==='weight' ? 'weightDeleted' : l.type==='collect' ? 'collectDeleted' : l.type==='circle' ? 'circleDeleted' : l.type==='contacts' ? 'contactsDeleted' : l.type==='reminders' ? 'remindersDeleted' : 'listDeleted'));
  // the server removes its items, history and suggestions, and takes it out of everyone's access;
  // changes still on their way are sent first. The main list's record is kept, marked deleted.
  const ref='ulists/'+o+'/lists/'+l.id;
  change('list.delete', {id:l.id}, [isMain ? {path:ref, op:'merge', data:{deleted:true, deletedAt:Date.now(), main:true}} : {path:ref, op:'delete'}]);
}
function addToolbar(){
  const sw=el('div','switcher'); sw.id='switcher';
  const bar=el('div','toolbar');
  // the user button opens the user menu (profile, language, about, sign out)
  const ub=el('button','chip user-btn'); ub.type='button'; ub.id='userBtn'; ub.setAttribute('aria-haspopup','dialog');
  ub.onclick=openUserMenu;
  // help chat (help-chat.js): questions about using the app
  const hb=el('button','chip help-btn','💬'); hb.type='button'; hb.id='helpBtn'; hb.setAttribute('aria-label',t('helpTitle')); hb.setAttribute('aria-haspopup','dialog'); hb.title=t('helpTitle');
  hb.onclick=openHelp;
  // notifications (notifications.js): what other people did on lists and notebooks shared with me
  // Sharing sits in the top bar; the people row below only appears when someone shares with me
  const share=el('button','chip share-btn'); share.type='button'; share.id='shareBtn'; share.setAttribute('aria-haspopup','dialog');
  share.setAttribute('aria-label', t('sharingBtn')); share.title=t('sharingBtn'); share.onclick=openSharing;
  // v127: Reminders has its own way in, next to the bell
  const rb=el('button','chip rem-btn','⏰'); rb.type='button'; rb.id='remBtn'; rb.setAttribute('aria-label',t('remindersPage')); rb.title=t('remindersPage');
  rb.onclick=()=>openRemindersPage();
  // v128: My pocket, Reminders and (v129) Sharing are tabs at the bottom, like most phone apps; the bell is in the top bar
  // v151: one slim bar: logo and name, then the bell, help and your photo together in one pill
  const tbActs=el('div','tb-acts'); tbActs.append(bellButton(), hb, ub);
  bar.append(el('span','tb-brand',t('docTitle')), tbActs);
  const tabs=el('nav','tabbar'); tabs.id='tabBar'; tabs.setAttribute('aria-label',t('tabsNav'));
  const th=el('button','tab tab-home'); th.type='button'; th.id='tabHome'; th.onclick=()=>{ if (inboxOpen()) closeInbox(); if (shareOpen) closeSharing(); goHome(); };
  th.append(el('span','tab-ic'), el('span','tab-l',t('myLists')));
  th.querySelector('.tab-ic').innerHTML=HOME_TAB_ICON;
  rb.className='tab tab-rem'; rb.textContent=''; const ri=el('span','tab-ic'); ri.append(el('span','tab-em','⏰')); rb.append(ri, el('span','tab-l',t('remindersPage')));
  rb.onclick=()=>{ if (inboxOpen()) closeInbox(); if (shareOpen) closeSharing(); openRemindersPage(); };
  share.className='tab tab-share';
  tabs.append(th, rb, share); document.body.appendChild(tabs); document.body.classList.add('tabs');
  // v162: while they step aside for the keyboard their height stays as it was, so the page doesn't get shorter and longer
  const setTabh=()=>{ if (tabs.offsetHeight) document.documentElement.style.setProperty('--tabh', tabs.offsetHeight+'px'); }; setTabh();
  // iPhone: while the keyboard is up the safe area at the bottom is 0, so the tabs are shorter for a moment; watch the
  // whole box (padding too) and measure again once the screen settles, so buttons above the tabs never end up on them
  if (window.ResizeObserver) new ResizeObserver(setTabh).observe(tabs, {box:'border-box'});
  const settle=()=>{ setTabh(); setTimeout(setTabh, 350); };
  window.addEventListener('resize', settle); if (window.visualViewport) window.visualViewport.addEventListener('resize', settle);
  document.addEventListener('visibilitychange', settle); window.addEventListener('pageshow', settle);
  // typing in the add bar with the phone's keyboard up: the keyboard needs the room, so the tabs step aside
  const ab=$('addbar'), vv=window.visualViewport;
  // v148: iPhone leaves fixed bars at the bottom of the whole screen, under the keyboard, and scrolls the page to
  // make room, which made the list jump and the add bar slip behind the keyboard. While typing, the add bar is moved
  // up to sit right on top of the keyboard (the visible part of the screen ends there), once per frame.
  // v162: on the way back up from the end of the page the whole keyboard's height has to be made up while the page is
  // moving, and the bar is always a frame behind, so it shook. It fades out for that stretch and is back once it's still.
  let pinRaf=0, lifted=0, stillT=0, scrolling=false;
  const still=()=>{ stillT=0; ab.classList.remove('moving'); };
  const pin=()=>{ pinRaf=0; if (!ab) return;
    const on=document.body.classList.contains('typing') && !!vv;
    const lift = on ? Math.max(0, screenBottom() - (vv.offsetTop + vv.height)) : 0;
    if (!on){ clearTimeout(stillT); still(); }
    else if (scrolling && Math.abs(lift-lifted)>1){ ab.classList.add('moving'); clearTimeout(stillT); stillT=setTimeout(still, 140); }
    lifted=lift; scrolling=false;
    ab.style.transform = lift>1 ? `translate3d(0,${-Math.round(lift)}px,0)` : ''; };
  const schedulePin=()=>{ if (!pinRaf) pinRaf=requestAnimationFrame(pin); };
  const kb=()=>{ document.body.classList.toggle('typing', !!ab && ab.contains(document.activeElement) && !!vv && vv.height < screenBottom()-120); schedulePin(); };
  if (ab){ ab.addEventListener('focusin', ()=>{ setTimeout(kb, 50); setTimeout(kb, 300); }); ab.addEventListener('focusout', ()=>setTimeout(kb, 0)); }
  if (vv){ vv.addEventListener('resize', kb); vv.addEventListener('scroll', schedulePin); }
  window.addEventListener('scroll', ()=>{ scrolling=true; schedulePin(); }, {passive:true});
  const sr=el('div','searchbar hidden'); sr.id='itemSearchBar';
  const si=document.createElement('input'); si.id='itemSearch'; si.type='text'; si.enterKeyHint='search'; si.placeholder=t('searchItemsPh'); si.setAttribute('aria-label',t('searchItems')); si.autocomplete='off';
  si.oninput=()=>{ itemQuery=si.value.trim(); render(); updateOtherHits(); };
  si.onkeydown=e=>{ if(e.key==='Escape'){ e.preventDefault(); toggleItemSearch(false); } };
  // ✕ (shown only while there is text) empties the box; iPhone: keep the focus so the tap lands before the keyboard drops
  const sx=el('button','sb-x','✕'); sx.type='button'; sx.setAttribute('aria-label',t('clearSearch')); sx.onclick=()=>toggleItemSearch(false); sx.onmousedown=e=>e.preventDefault();
  sr.append(si, sx);
  sw.setAttribute('aria-label', t('peopleNav'));
  const lb=el('div','listbar'); lb.id='listbar'; lb.setAttribute('aria-label', t('listsNav'));
  const ld=el('div','list-desc hidden'); ld.id='listDesc';
  const os=el('div','owner-strip hidden'); os.id='ownerStrip'; os.setAttribute('role','note');
  const nav=el('nav','navcard'); nav.append(sw, os, lb);
  // the user menu sits at the very top of the page, above the title
  bar.classList.add('topbar'); const hdr=document.querySelector('header'); hdr.before(bar);
  // keep the pinned title just under the pinned top bar (styles.css --tbh)
  const setTbh=()=>document.documentElement.style.setProperty('--tbh', bar.offsetHeight+'px'); setTbh();
  if (window.ResizeObserver) new ResizeObserver(setTbh).observe(bar);
  // the people row and the list tabs come first; the open list's title, description and tabs follow under them
  hdr.before(nav); hdr.querySelector('.top').after(ld);
  // where the title starts on the page, also while it's pinned (see slimHeader), and a budget's totals hanging under it
  const ht=el('div'); ht.id='headerTop'; hdr.before(ht);
  const bp=el('div','budget-pin hidden'); bp.id='budgetPin'; bp.setAttribute('aria-hidden','true'); hdr.append(bp);
  // search belongs to the open list, notebook or budget: it sits beside its tabs, not in the top bar
  const md=hdr.querySelector('.mode'), acts=el('div','top-acts'); md.before(acts); acts.append(md);
  // the search box is always open, under the tabs and the list's progress bar (v143: the bar sat under the search box
  // and read as a second bar; now it stays with the title and tabs it belongs to)
  hdr.querySelector('.progress').after(sr);
  const logo=document.createElement('img'); logo.className='tb-logo'; logo.alt='Tickwise'; logo.width=36; logo.height=36; logo.setAttribute('data-theme-icon','');
  logo.src='icons/theme-'+((window.TickwiseThemes && window.TickwiseThemes.current()) || 'ocean')+'.svg?v=187'; bar.prepend(logo);
  renderUserBtn();
}
const HOME_TAB_ICON='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/></svg>';
// the Reminders tab: how many are missed or still to come today
function updateRemTab(){
  const b=$('remBtn'); if (!b) return;
  let n=0;
  const l=owner===uid && lists.find(x=>x.builtIn), docs=l ? homeDocs(l) : null;
  if (docs){ const now=Date.now(), end=addDays(dayStart(now),1); n=docs.filter(i=>!i.done && i.due && +i.due<end).length; }
  let c=b.querySelector('.tab-n'); if (c) c.remove();
  if (n){ c=el('span','tab-n', n>99 ? '99+' : String(n)); c.setAttribute('aria-hidden','true'); b.querySelector('.tab-ic').appendChild(c); }
  b.setAttribute('aria-label', n ? t('remindersPage')+', '+t('rTabCount',{n}) : t('remindersPage'));
}
function renderUserBtn(){
  const ub=$('userBtn'); if(!ub) return;
  ub.innerHTML='';
  // first name only, so the top bar fits on one line on a phone
  // v151: just your initials in the bar; the name stays for screen readers
  ub.append(el('span','av',initialsOf(me)), el('span','who-am-i sr-only',(me||'').trim().split(/\s+/)[0]||me));
  ub.title=me||'';
  ub.setAttribute('aria-label', t('userMenu'));
}
// ---- user menu: profile (editable), language, about, sign out ----
let userMenu=null;
function closeUserMenu(){ userMenu=null; const s=$('userSheet'); if(s) s.remove(); }
function openUserMenu(){ userMenu={name:me, err:'', msg:'', busy:false}; renderUserMenu(); }
function renderUserMenu(){
  if(!userMenu) return; const U=userMenu;
  if (U.pw) return;   // changing the password: keep what is typed
  if (U.look) return renderLook(U);
  let wrap=$('userSheet');
  if (wrap){ const i=$('uName'); if(i) U.name=i.value; }
  else { wrap=el('div','sheet user-sheet'); wrap.id='userSheet'; wrap.onclick=e=>{ if(e.target===wrap) closeUserMenu(); }; document.body.appendChild(wrap); }
  wrap.innerHTML='';
  const box=el('div','box u-page'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('userMenu'));
  // who I am: avatar, name and email, with ✎ to change the name
  const head=el('div','u-head'); head.append(el('span','av big',initialsOf(me)));
  const who=el('div','u-who'); who.append(el('b',null,me), el('div','sub',myEmail)); head.appendChild(who);
  // the close button sits in its own row above the card, and stays in view while the menu scrolls
  const top=el('div','sheet-top'); top.appendChild(el('h3',null,t('userMenu')));
  const close=el('button','sheet-x u-close','✕'); close.type='button'; close.setAttribute('aria-label',t('close')); close.onclick=closeUserMenu; top.appendChild(close);
  box.append(top, head);
  if (U.editing || U.err){
    const form=el('div','u-edit');
    const lb=el('label',null,t('yourName')); lb.htmlFor='uName'; form.appendChild(lb);
    const row=el('div','u-edit-row');
    const inp=document.createElement('input'); inp.id='uName'; inp.maxLength=40; inp.value=U.name; inp.autocomplete='name';
    inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); saveProfile(); } if(e.key==='Escape'){ e.preventDefault(); U.editing=false; U.err=''; U.name=me; renderUserMenu(); } };
    const save=el('button','btn btn-primary u-save',t('saveProfile')); save.type='button'; save.id='uSave'; save.onclick=saveProfile;
    if (U.busy) busyLook(save, t('savingBtn'));
    row.append(inp, save); form.appendChild(row); box.appendChild(form);
    if (U.focusName){ U.focusName=false; setTimeout(()=>{ try{ inp.focus(); inp.select(); }catch(e){} },30); }
  } else {
    const ed=el('button','u-edit-btn'); ed.type='button'; ed.id='uEdit'; ed.innerHTML=ICON.pencil; ed.setAttribute('aria-label',t('editName')); ed.title=t('editName');
    ed.onclick=()=>{ U.editing=true; U.focusName=true; U.msg=''; renderUserMenu(); };
    head.appendChild(ed);
  }
  if (U.err) box.appendChild(el('div','lerr',U.err));
  if (U.msg) box.appendChild(el('div','umsg',U.msg));
  // v175: a short list; the colours and light or dark have a page of their own
  const item=(tag,ic,label,id,state)=>{ const x=el(tag,'u-item'); if(tag==='button') x.type='button'; if(id) x.id=id; x.append(uIcon(ic), el('span','u-t',label)); if (state) x.append(state); x.append(el('span','u-chev','›')); return x; };
  const part=(key, ...rows)=>{ if (key) box.appendChild(el('div','u-label',t(key))); const m=el('div','u-menu'); m.append(...rows); box.appendChild(m); };
  const T=window.TickwiseThemes, openLook=()=>{ U.look=true; U.msg=''; U.err=''; U.editing=false; renderUserMenu(); };
  const looks=[];
  if (T){
    const cur=el('span','u-state',themeName(T.current())); cur.prepend(el('i','u-dot'));
    const color=item('button','drop',t('themeTitle'),'uColor',cur), mode=item('button','moon',t('modeTitle'),'uMode',el('span','u-state',modeName(T.mode())));
    color.onclick=mode.onclick=openLook; looks.push(color,mode);
  }
  const lrow=el('div','u-item u-lang'); lrow.append(uIcon('globe'), el('span','u-t',t('languageTitle')));
  const seg=el('div','seg u-seg');
  for (const [code,label] of [['en','English'],['ar','عربي']]){
    const on=(code==='ar')===isAr;
    const sb=el('button','seg-b'+(on?' on':''),label); sb.type='button'; sb.lang=code; sb.setAttribute('aria-pressed',String(on));
    if (!on){ sb.id='uLang'; sb.onclick=()=>setLang(code); }
    seg.appendChild(sb);
  }
  lrow.appendChild(seg); part('appearance', ...looks, lrow);
  const help=item('button','chat',t('helpTitle'),'uHelp'); help.onclick=()=>{ closeUserMenu(); openHelp(); };
  const reset=item('button','key',t('resetPassword'),'uReset');
  reset.onclick=()=>{ U.pw=true; U.msg=''; U.err=''; renderPassword(U); };
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const inst=item('button','phone',t('installApp'),'uInstall');
  inst.onclick=async()=>{
    const p=window._installPrompt;
    if (p){ window._installPrompt=null; try{ await p.prompt(); await p.userChoice; }catch(e){} return closeUserMenu(); }
    const ios=/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    U.msg=t(ios?'installIos':'installOther'); U.err=''; renderUserMenu();
  };
  const push=item('button','bell',t('pushTitle'),'uPush', U.push ? el('span','u-state'+(U.push==='on'?' on':''),t(U.push==='on'?'pushOn':'pushOff')) : null);
  if (U.pushBusy) busyLook(push, t('pushTitle'));
  push.onclick=togglePush;
  if (U.push===undefined){ U.push=null; pushState().then(s=>{ U.push=s; if (userMenu===U) renderUserMenu(); }); }
  const site=item('a','info',t('aboutApp').replace(/^ℹ️\s*/,'')); site.href='about/'; site.target='_blank'; site.rel='noopener'; site.onclick=syncSiteLang;
  // only for accounts in the Admin:Emails setting (the server checks it again on every admin call)
  const admin=item('a','shield',t('adminPage'),'uAdmin'); admin.href='admin/';
  part('accountPart', push, reset, ...(standalone?[]:[inst]));
  part('', help, site, ...(currentUser()?.admin?[admin]:[]));
  const out=el('button','u-out',t('signOut')); out.type='button'; out.id='uSignOut';
  out.onclick=async()=>{ busyButton(out, t('signingOut')); try{ await signOut(); }catch(e){} try{localStorage.removeItem('listsOwner')}catch(e){} location.reload(); };
  box.appendChild(out);
  wrap.appendChild(box);
}
// the drawn icons of the account page's rows
const U_ICONS={
  drop:'<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/>',
  moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  auto:'<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  bell:'<path d="M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20.5h4"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l3 3"/>',
  chat:'<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  phone:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.1"/>',
  shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'
};
const uSvg = (n,size=19) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${U_ICONS[n]}</svg>`;
function uIcon(n){ const s=el('span','u-ic'); s.innerHTML=uSvg(n); return s; }
// ---- "App colour" in the account menu (v175): a small picture of the app, the colours, and light or dark ----
function renderLook(U){
  const wrap=$('userSheet'); if (!wrap) return;
  // a choice draws the page again: stay at the same place, on the same button
  const old=wrap.querySelector('.box.look'), at=old ? old.scrollTop : 0, f=old && document.activeElement, on=f && old.contains(f) ? (f.dataset.theme ? `[data-theme="${f.dataset.theme}"]` : f.dataset.mode ? `[data-mode="${f.dataset.mode}"]` : '') : '';
  const box=el('div','box u-page look'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('themeTitle'));
  const top=el('div','sheet-top');
  const bk=el('button','sheet-x pw-back'); bk.type='button'; bk.id='lookBack'; bk.setAttribute('aria-label',t('pwBack')); bk.append(el('span',null,'‹')); bk.onclick=()=>{ U.look=false; U.msg=''; renderUserMenu(); };
  const close=el('button','sheet-x u-close','✕'); close.type='button'; close.setAttribute('aria-label',t('close')); close.onclick=closeUserMenu;
  top.append(bk, el('h3',null,t('themeTitle')), close);
  box.append(top, lookPreview(), themePicker());
  wrap.innerHTML=''; wrap.appendChild(box); box.scrollTop=at;
  if (on) box.querySelector(on)?.focus({preventScroll:true}); else if (!old) bk.focus({preventScroll:true});
}
// My pocket and a list in small, drawn with the app's own colours, so it always shows the colour that is on
function lookPreview(){
  const pv=el('div','look-pv'); pv.setAttribute('aria-hidden','true');
  const hd=el('div','lk-hd'); hd.append(el('b',null,t('myLists')), el('span','lk-new','+ '+t('newShort')));
  const tiles=el('div','lk-tiles');
  for (const [key,n,sel] of [['homeAll',14,1],['grpNotebooks',4,0]]){ const x=el('span',sel?'on':''); x.append(el('span',null,t(key)), el('b',null,String(n))); tiles.append(x); }
  const line=(key,done)=>{ const x=el('div','lk-it'+(done?' y':'')), i=el('i'); if (done) i.innerHTML=ICON.check; x.append(i, el('span',null,t(key))); return x; };
  const bar=el('div','lk-bar'); bar.append(el('i'));
  pv.append(hd, tiles, line('lookDone',true), line('lookToDo',false), bar); return pv;
}
// ---- "Change password" in the account menu: the current password, then the new one twice ----
const EYE='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>';
const TICK='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function renderPassword(U){
  const wrap=$('userSheet'); if (!wrap) return;
  const back=msg=>{ U.pw=false; U.msg=msg||''; renderUserMenu(); };
  const box=el('div','box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label',t('resetPassword'));
  const top=el('div','sheet-top');
  const bk=el('button','sheet-x pw-back'); bk.type='button'; bk.id='pwBack'; bk.setAttribute('aria-label',t('pwBack')); bk.append(el('span',null,'‹')); bk.onclick=()=>back();
  const close=el('button','sheet-x u-close','✕'); close.type='button'; close.setAttribute('aria-label',t('close')); close.onclick=closeUserMenu;
  top.append(bk, el('h3',null,t('resetPassword')), close);
  const form=el('form','pw-form'); form.id='pwForm'; form.noValidate=true;
  // for password managers: whose password this is
  const user=document.createElement('input'); user.type='email'; user.autocomplete='username'; user.value=myEmail; user.readOnly=true; user.hidden=true;
  const inputs=[], eyes=[];
  const field=(id,label,auto,ph)=>{
    const f=el('div','np-field'), lb=el('label',null,label), w=el('div','np-in'), i=document.createElement('input'), eye=el('button','np-eye');
    lb.htmlFor=i.id=id; i.type='password'; i.autocomplete=auto; if (ph) i.placeholder=ph; i.oninput=typed;
    eye.type='button'; eye.innerHTML=EYE; eye.setAttribute('aria-label',t('newPassShow')); eye.setAttribute('aria-pressed','false');
    eye.onclick=()=>{ const show=i.type==='password'; for (const x of inputs) x.type=show?'text':'password'; for (const x of eyes) x.setAttribute('aria-pressed',String(show)); };
    inputs.push(i); eyes.push(eye); w.append(i,eye); f.append(lb,w); form.appendChild(f); return i;
  };
  form.append(user);
  const now=field('pwNow',t('pwNow'),'current-password'), next=field('pwNew',t('newPassLabel'),'new-password',t('passPh')), again=field('pwNew2',t('newPassAgain'),'new-password',t('confirmPassPh'));
  const rules=el('ul','np-rules'), rule=words=>{ const li=el('li'), i=el('i'); i.setAttribute('aria-hidden','true'); i.innerHTML=TICK; li.append(i, el('span',null,words)); rules.appendChild(li); return li; };
  const long=rule(t('passPh')), same=rule(t('newPassSame'));
  const note=el('div','auth-alert hidden'); note.id='pwMsg'; note.setAttribute('role','alert');
  const say=(kind,words,at)=>{
    note.innerHTML=''; note.className='auth-alert'+(words ? ' '+kind+' pop' : ' hidden');
    for (const i of inputs){ i.classList.toggle('bad',i===at); if (i===at) i.setAttribute('aria-invalid','true'); else i.removeAttribute('aria-invalid'); }
    if (words){ const ic=el('span','ic'); ic.setAttribute('aria-hidden','true'); note.append(ic, el('span','msg',words)); }
    if (at) at.focus(); else if (words) note.scrollIntoView({block:'nearest'});
  };
  function typed(){ say(); long.classList.toggle('ok',next.value.length>=6); same.classList.toggle('ok',!!next.value && next.value===again.value); }
  const save=el('button','btn btn-primary u-save',t('newPassSave')); save.type='submit'; save.id='pwSave';
  const mail=el('button','linkbtn',t('pwForgot')); mail.type='button'; mail.id='pwMail';
  form.append(rules, el('p','sub',t('pwOthers')), note, save, mail);
  const trouble=(e,other)=>{ const c=(e && e.code)||''; return t(c.includes('too-many') ? 'errMany' : c.includes('network') ? 'errNet' : other); };
  form.onsubmit=async e=>{
    e.preventDefault(); if (save.disabled || mail.disabled) return;
    if (!now.value) return say('err',t('pwNowNeeded'),now);
    if (!next.value) return say('err',t('newPassNeeded'),next);
    if (next.value.length<6) return say('err',t('errWeak'),next);
    if (next.value!==again.value) return say('err',t(again.value?'passMismatch':'confirmPassNeeded'),again);
    if (next.value===now.value) return say('err',t('pwSame'),next);
    say(); const idle=busyButton(save,t('savingBtn'));
    try{ await buttonWork(changePassword(now.value, next.value)); }
    catch(err){
      idle(); const c=(err && err.code)||'';
      if (c.includes('invalid-credential')){ now.value=''; return say('err',t('pwWrong'),now); }
      return say('err', c.includes('weak-password') ? t('errWeak') : trouble(err,'errGeneric'));
    }
    if (userMenu===U && U.pw) back(t('pwChanged'));
  };
  mail.onclick=async()=>{
    if (save.disabled || mail.disabled) return;
    say(); const idle=busyButton(mail,t('sendingReset'));
    try{ await buttonWork(requestPasswordReset(myEmail, lang)); idle(); say('ok',t('pwResetSent',{email:myEmail})); }
    catch(e){ idle(); say('err', e && e.code==='auth/reset-unavailable' ? t('resetUnavailable') : trouble(e,'errGeneric')); }
  };
  box.append(top, form); wrap.innerHTML=''; wrap.appendChild(box);
  setTimeout(()=>{ try{ now.focus(); }catch(e){} },30);
}
// ---- phone notifications (Web Push; server/Push). One subscription per device, kept by the browser ----
const pushReady = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function pushSub(){ if (!pushReady()) return null; const reg=await navigator.serviceWorker.getRegistration(); return reg ? reg.pushManager.getSubscription() : null; }
async function pushState(){ try{ return (await pushSub()) && Notification.permission==='granted' ? 'on' : 'off'; }catch(e){ return 'off'; } }
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unB64u = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4)), c=>c.charCodeAt(0));
const sendSub = sub => pushCall('subscribe', { endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')), lang });
async function togglePush(){
  const U=userMenu; if (!U || U.pushBusy) return;
  U.msg=''; U.err='';
  if (!pushReady()){
    const ios=/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    U.err=t(ios && !(matchMedia('(display-mode: standalone)').matches || navigator.standalone) ? 'pushIos' : 'pushUnsupported'); return renderUserMenu();
  }
  U.pushBusy=true; renderUserMenu();
  try{
    const cur=await pushSub();
    if (cur && U.push==='on'){
      await pushCall('unsubscribe', { endpoint: cur.endpoint }).catch(()=>{});
      await cur.unsubscribe().catch(()=>{});
      U.push='off'; U.msg=t('pushOffMsg');
    } else {
      const perm = await Notification.requestPermission();
      if (perm!=='granted'){ U.err=t('pushBlocked'); U.push='off'; }
      else {
        const { key } = await pushCall('key');
        const reg = await navigator.serviceWorker.getRegistration() || await Promise.race([navigator.serviceWorker.ready, new Promise((_,no)=>setTimeout(()=>no(new Error('no service worker')), 8000))]);
        const sub = cur || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unB64u(key) });
        await sendSub(sub);
        await pushCall('test', {}).catch(()=>{});
        U.push='on'; U.msg=t('pushOnMsg');
      }
    }
  }catch(e){ U.err=t('pushFailed'); }
  U.pushBusy=false; renderUserMenu();
}
// on every start: tell the server this device's subscription again (it may have dropped it, or the language changed)
async function refreshPush(){ try{ const sub=await pushSub(); if (sub && Notification.permission==='granted') await sendSub(sub); }catch(e){} }
// App colour: the themes in scripts/themes.js, kept on this device: a circle each, the chosen one's name above them,
// and Auto / Light / Dark under them.
const themeName = n => t('theme' + n[0].toUpperCase() + n.slice(1));
const modeName = m => t('mode' + m[0].toUpperCase() + m.slice(1));
function themePicker(){
  const T=window.TickwiseThemes, wrap=el('div','theme-pick');
  if (!T) return wrap;
  const cur=T.current(), dk=T.isDark ? T.isDark() : dark(), say=msg=>{ if (userMenu){ userMenu.msg=msg; userMenu.err=''; renderUserMenu(); } };
  const top=el('div','theme-top'); top.append(el('b','theme-cur',themeName(cur)), el('span',null,t('themeCount',{n:T.ORDER.length})));
  const row=el('div','theme-row'); row.setAttribute('role','radiogroup'); row.setAttribute('aria-label',t('themeTitle'));
  for (const n of T.ORDER){
    const c=T.THEMES[n], b=el('button','theme-swatch'+(n===cur?' on':'')); b.type='button'; b.dataset.theme=n; b.title=themeName(n);
    b.setAttribute('role','radio'); b.setAttribute('aria-checked', String(n===cur)); b.setAttribute('aria-label',themeName(n));
    b.style.setProperty('--sw', dk && c.da ? c.da : c.a); b.style.setProperty('--sw2', c.h2);
    if (n===cur) b.innerHTML=ICON.check;
    b.onclick=()=>{ T.set(n); say(t('themeSet',{name:themeName(n)})); };
    row.appendChild(b);
  }
  wrap.append(top, row);
  if (T.setMode){
    wrap.append(el('div','theme-top mode-t',t('modeTitle')));
    const mr=el('div','mode-row'); mr.setAttribute('role','radiogroup'); mr.setAttribute('aria-label',t('modeTitle'));
    const cm=T.mode();
    for (const m of T.MODES){
      const b=el('button','mode-card'+(m===cm?' on':'')); b.type='button'; b.dataset.mode=m;
      b.setAttribute('role','radio'); b.setAttribute('aria-checked', String(m===cm));
      b.innerHTML=uSvg({auto:'auto',light:'sun',dark:'moon'}[m],17); b.append(el('span',null,modeName(m)));
      b.onclick=()=>{ T.setMode(m); render(); say(t('modeSet_'+m)); };
      mr.appendChild(b);
    }
    wrap.append(mr);
  }
  const hint=el('div','theme-hint',(userMenu && userMenu.msg) || t('themeHint')); hint.setAttribute('role','status'); wrap.append(hint);
  return wrap;
}
async function saveProfile(){
  const U=userMenu; if(!U || U.busy) return;
  const name=($('uName').value||'').trim().replace(/\s+/g,' ').slice(0,40);
  U.name=name; U.msg='';
  if(!name){ U.err=t('enterName'); return renderUserMenu(); }
  if((name.match(/\p{L}/gu)||[]).length<3){ U.err=t('nameShort'); return renderUserMenu(); }
  if(name===me){ U.err=''; U.editing=false; U.msg=t('profileSaved'); return renderUserMenu(); }
  U.busy=true; U.err=''; renderUserMenu();
  try{
    // the server renames the account and tells the people I share with
    await buttonWork(serverAct('profile.rename', {name}));
    const cu=currentUser(); if (cu) cu.displayName=name;
    me=name; names[me]=me;
    U.busy=false; U.editing=false; U.msg=t('profileSaved'); renderUserBtn(); renderSwitcher(); render(); renderUserMenu();
  }catch(e){ U.busy=false; U.err=t('errSave'); renderUserMenu(); }
}
document.addEventListener('keydown', e=>{ if(e.key==='Escape' && userMenu) closeUserMenu(); });
const parseMain = mv => ({name:String(mv.name||'').slice(0,40), emoji:LIST_ICONS.includes(mv.emoji)?mv.emoji:'🛒', description:String(mv.description||'').slice(0,120), type:TYPES[mv.type]?mv.type:'shopping', createdAt:+mv.createdAt||0, deleted:!!mv.deleted, limit:null, currency:'', archived:!!mv.archived, archivedAt:+mv.archivedAt||0});
// v126: ulists/{me}/lists/reminders is the built-in Reminders page (made by the server); its name follows the language
const parseList = (id,v) => ({id, name:id==='reminders' && v.type==='reminders' ? t('remindersPage') : String(v.name||t('list')).slice(0,40), builtIn:id==='reminders' && v.type==='reminders', emoji:LIST_ICONS.includes(v.emoji)?v.emoji:'🛒', description:String(v.description||'').slice(0,120), type:TYPES[v.type]?v.type:'shopping', createdAt:+v.createdAt||0, limit:+v.limit>0?+v.limit:null, currency:String(v.currency||'').slice(0,6), month:String(v.month||''), monthFrom:String(v.monthFrom||''), paused:!!v.paused, archived:!!v.archived, archivedAt:+v.archivedAt||0, unit:v.unit==='lb'?'lb':'kg', start:+v.start>0?+v.start:null, goal:+v.goal>0?+v.goal:null, each:+v.each>0?+v.each:null, aim:v.aim==='gain'?'gain':v.aim==='lose'?'lose':'', ...(v.type==='circle' ? {every:CIRCLE_EVERY.includes(v.every)?v.every:'month', startDay:String(v.startDay||''), startedAt:+v.startedAt||0} : {})});
function openList(o, lid){
  // no list named, on opening the app or another person's lists: the home page; a list named: that list
  if (o!==owner){ homePage=0; homeFilter='all'; homeQuery=''; }
  notePocketUse(o);
  if (lid===undefined){ if (o!==owner || !openedOnce) homeView=true; } else if (lid!==listId || o!==owner) homeView=false;
  openedOnce=true;
  contactId=null; closeContactForm();
  if (noteEd) closeNote(true);   // sends what was typed to the list it belongs to
  unsubs.forEach(f=>{ try{f()}catch(e){} }); unsubs=[];
  clearTimeout(reachTimer);   // the "can't reach" warning was for the list we're leaving
  const fresh = o===uid && newAccount;
  if (o!==owner){ lists=[]; listsLoaded=false; mainInfo={name:'', emoji:'🛒', description:'', createdAt:0, deleted:fresh, unknown:!fresh}; }
  owner=o; store('listsOwner', o);
  listId = lid || store('lastList:'+o) || (fresh ? 'none' : 'main');
  if (listsLoaded && (listId==='none' ? allLists().length : !allLists().some(l=>l.id===listId)) && !pendingLists.has(listId)) listId=firstListId();
  store('lastList:'+o, listId);
  items=new Map(); trips=[]; tripIds=[]; recent=[]; setStatus(''); readyHint=false; itemsSeen=false; tripsSeen=false; budgetConfirm=false;
  notes=new Map(); notesLoaded=false; notesSeen=false; activity=[]; notesFor=null; files=null;
  if (itemQuery || itemSearchOn) toggleItemSearch(false);
  curBase = hasList() ? listBase(o, listId) : '';
  db = hasList() ? mkDb(curBase) : null;
  renderSwitcher(); renderLists(); render();
  // fromServer: the server's own copy, with none of this phone's changes still on their way.
  // Only that can say a new list really exists; until then it stays pending, so a list read that
  // left before it was created can't make it look deleted.
  const afterLists = (fromServer=true)=>{
    if (fromServer) for (const l of lists) pendingLists.delete(l.id);
    if (fromServer && o===uid) moveOldReminders();
    if (listsLoaded && !pendingLists.has(listId)){
      const gone = listId==='none' ? allLists().length>0 : !allLists().some(l=>l.id===listId);
      // a Reminders list from v125 moved into the Reminders page: go there
      if (gone && shownType==='reminders' && lists.some(l=>l.id==='reminders')){ closeListSheet(); openList(o, 'reminders'); return; }
      if (gone){
        const wasReal = listId!=='none' && listId!=='main';
        const wasHome=homeView; closeListSheet(); openList(o, firstListId()); if (wasReal || wasHome) goHome(); if (wasReal) setStatus(t(shownType==='notes' ? 'notebookGone' : shownType==='budget' ? 'budgetGone' : shownType==='split' ? 'splitGone' : shownType==='weight' ? 'weightGone' : shownType==='collect' ? 'collectGone' : shownType==='circle' ? 'circleGone' : shownType==='contacts' ? 'contactsGone' : shownType==='reminders' ? 'remindersGone' : 'listGone'), true); return;
      }
    }
    renderLists(); updateTitle(); if (!editing) render(); if (shareOpen) renderSharing();
  };
  if (o===uid){
    unsubs.push(listen(collection('ulists/'+o+'/lists'), snap=>{
      if (o!==owner) return;
      const md = snap.docs.find(d=>d.id==='main');
      // no main record: a new account has no main list; an older account has one only if the server says so
      // (a copy kept on this phone may simply not have it yet)
      const cached = snap.metadata && snap.metadata.fromCache;
      mainInfo = md ? parseMain(md.data()||{}) : newAccount ? parseMain({deleted:true}) : {...parseMain({}), unknown:!!cached};
      // the main list existed before dates were recorded: date it from when the account was created
      if (!mainInfo.createdAt && !mainInfo.deleted && !mainDateFixed && (!snap.metadata || !snap.metadata.fromCache)){
        mainDateFixed=true;
        const cu=currentUser(), ts=(cu && Date.parse(cu.metadata && cu.metadata.creationTime)) || Date.now();
        mainInfo.createdAt=ts;
        serverAct('list.dateMain', {}, [{path:'ulists/'+o+'/lists/main', op:'merge', data:{createdAt:ts, main:true}}]).catch(()=>{});
      }
      lists = sortLists(snap.docs.filter(d=>d.id!=='main').map(d=>parseList(d.id, d.data()||{})), lang);
      const fromServer = !snap.metadata || (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites);
      if (!snap.metadata || !snap.metadata.fromCache) listsLoaded=true;
      afterLists(fromServer);
    }, ()=>{}));
  } else {
    // someone else's lists: watch only the lists they shared with me, one by one
    if (!sharedLoaded){ renderLists(); return; }   // wait until I know what they share with me
    const shared = (sharedWithMe.find(x=>x.uid===o)||{}).lists || {};
    const ids = Object.keys(shared), metas = {}, seen = new Set();
    mainInfo = {...mainInfo, deleted: !shared.main};
    const rebuild = ()=>{
      if (o!==owner) return;
      if (shared.main) mainInfo = metas.main ? parseMain(metas.main) : {...parseMain({}), unknown:true};
      lists = sortLists(ids.filter(id=>id!=='main' && metas[id]).map(id=>parseList(id, metas[id])), lang);
      listsLoaded = seen.size>=ids.length;
      afterLists();
    };
    if (!ids.length){ listsLoaded=true; rebuild(); }
    for (const id of ids) unsubs.push(listen(doc('ulists/'+o+'/lists/'+id), s=>{
      metas[id] = s.exists() ? (s.data()||{}) : (id==='main' ? {} : null); seen.add(id); rebuild();
    }, ()=>{ metas[id] = id==='main' ? {deleted:true} : null; seen.add(id); rebuild(); }));
  }
  if (!hasList()) return;   // no lists: only the list of lists is watched
  const curListAt = listId;
  let reachWarn=false;
  const timer = reachTimer = setTimeout(()=>{ reachWarn=true; setStatus(t('cantReach'), true, true); }, 10000);
  unsubs.push(db.collection('items').listen(snap=>{
    if (o!==owner || listId!==curListAt) return;
    if (!snap.metadata.fromCache){ clearTimeout(timer); if(reachWarn){ reachWarn=false; setStatus(''); } }
    itemsSeen=true;
    items = new Map(snap.docs.map(d=>{ const v=d.data()||{}; return [d.id, {id:d.id, name:String(v.name||(+v.weight>0?'':'Item')), qty:(+v.qty>0?+v.qty:1), unit:UNIT_IDS.includes(v.unit)?v.unit:'', repeat:okRepeat(v.repeat)?v.repeat:'', paidBy:v.paidBy?String(v.paidBy):'', paidByUid:v.paidByUid?String(v.paidByUid):null, ...(v.pay ? {pay:true, paidTo:String(v.paidTo||''), paidToUid:v.paidToUid?String(v.paidToUid):null} : {}), ...(Array.isArray(v.forUids) && v.forUids.length ? {forUids:v.forUids.map(String), forNames:(Array.isArray(v.forNames)?v.forNames:[]).map(String)} : {}), assignee:v.assignee?String(v.assignee):null, assigneeName:String(v.assigneeName||''), cat:String(v.cat||'other'), ...(v.catSet ? {catSet:true} : {}), ...(v.excluded ? {excluded:true} : {}), note:String(v.note||''), done:!!v.done, addedBy:v.addedBy?String(v.addedBy):null, doneBy:v.doneBy?String(v.doneBy):null, doneAt:+v.doneAt||null, createdAt:+v.createdAt||0, due:+v.due>0?+v.due:null, ...(+v.roundAt>0 ? {roundAt:+v.roundAt} : {}), ...(v.from && v.from.uid ? {from:{uid:String(v.from.uid), name:String(v.from.name||'')}, src:String(v.src||'')} : {}), ...(v.with && typeof v.with==='object' && Object.keys(v.with).length ? {with:Object.fromEntries(Object.entries(v.with).map(([k,x])=>[k,String(x||'')]))} : {}), ...(okEvery(+v.every) ? {every:+v.every, ...(+v.until>0 ? {until:+v.until} : {})} : {}), photo:parsePhoto(v.photo), ...parseContact(v), amount:+v.amount||0, ...(v.method ? {method:['cash','bank','other'].includes(v.method)?v.method:'cash', bank:String(v.bank||''), toBank:String(v.toBank||''), paid:v.paid!==false, paidAt:+v.paidAt||0, ...(v.uid ? {uid:String(v.uid)} : {})} : {}), ...(+v.turn>0 ? {turn:+v.turn, pays:v.pays && typeof v.pays==='object' ? v.pays : {}, gotAt:+v.gotAt||0, ...(v.was ? {was:String(v.was)} : {}), ...(+v.joined>0 ? {joined:+v.joined} : {}), ...(+v.leftAt>0 ? {leftAt:+v.leftAt, leftTurn:+v.leftTurn||0, leftGot:+v.leftGot||0, owed:v.owed && typeof v.owed==='object' ? v.owed : {}, back:v.back && typeof v.back==='object' ? v.back : {}} : {}), ...(v.uid ? {uid:String(v.uid)} : {})} : {}), ...(+v.weight>0 ? {weight:+v.weight, day:/^\d{4}-\d{2}-\d{2}$/.test(v.day||'') ? v.day : dayKey(+v.createdAt||Date.now())} : {})}]; }));
    if (!snap.metadata.fromCache) autoClearOld();
    for (const it of items.values()){ if(it.addedBy) names[it.addedBy]=it.addedBy; if(it.doneBy) names[it.doneBy]=it.doneBy; }
    if (!editing) render();
  }, err=>{ clearTimeout(timer); itemsSeen=true; if (!editing) render();
    if (err.code==='permission-denied'){
      // the list may already have changed (someone's list record arrived, or the person opened another one): only leave if still here
      if (o!==owner || listId!==curListAt) return;
      setStatus(t('noAccess'), true); if(o!==uid) setTimeout(()=>{ if (owner===o && listId===curListAt) openList(uid); }, 1500); }
    else setStatus(t('liveStopped'), true, true); }));
  const myList=listId;
  unsubs.push(db.collection('trips').listen(snap=>{
    if (o!==owner || myList!==listId) return;
    tripIds = snap.docs.map(d=>d.id); tripsSeen=true;
    trips = sortTrips(snap.docs.map(d=>{ const v=d.data()||{};
      const raw = Array.isArray(v.items) ? v.items.map((i,n)=>[String(n),i]) : Object.entries(v.items||{});
      const list = raw.filter(([k,i])=>i&&i.name).map(([k,i])=>({key:k, name:String(i.name), qty:(+i.qty>0?+i.qty:1), unit:UNIT_IDS.includes(i.unit)?i.unit:'', cat:String(i.cat||'other'), note:String(i.note||''), by:i.by?String(i.by):(v.by?String(v.by):null), at:+i.at||0, amount:+i.amount||0, paidBy:i.paidBy?String(i.paidBy):'', ...(i.excluded ? {excluded:true} : {}), ...(i.pay ? {pay:true, paidTo:String(i.paidTo||'')} : {}), ...(Array.isArray(i.forNames) && i.forNames.length ? {forNames:i.forNames.map(String)} : {})}));
      // a budget's past month ("Start a new month"): dated when it was closed, with its total and limit
      if (v.kind==='period') return {id:d.id, at:+v.at||0, period:true, from:+v.from||0, total:+v.total||0, limit:+v.limit>0?+v.limit:null, closedBy:v.closedBy?String(v.closedBy):'', items:list};
      const last = list.reduce((m,i)=>Math.max(m,i.at), 0) || +v.at || 0;
      return {id:d.id, at:last, items:list}; }));
    if (!editing && (mode==='trips' || isBudget())) render();   // a budget's past months say which month it is on
  }, ()=>{ if (o===owner && myList===listId){ tripsSeen=true; if (!editing && isBudget()) render(); } }));
  unsubs.push(db.doc('meta/files').listen(snap=>{
    if (o!==owner || myList!==listId) return;
    files = parseFiles(snap.exists ? snap.data() : null); renderFiles();
  }, ()=>{}));
  unsubs.push(db.doc('meta/recent').listen(snap=>{
    if (o!==owner || myList!==listId) return;
    const v = snap.exists ? snap.data() : null;
    recent = (v && Array.isArray(v.items)) ? v.items.filter(r=>r && r.name).map(r=>({name:String(r.name), cat:String(r.cat||'other')})).slice(0,30) : [];
    if (!editing) render();
  }, ()=>{}));
}

// ---- sharing page ----
// shareWork: the one sharing change on its way ({kind:'role', who, list, role} | {kind:'remove', who} | {kind:'back', who}), shown on its button
let shareWork=null;
// v141 Sharing has two tabs (People | My things) and three sub-pages: add (Share with someone), person, thing
let shareView='list', shareTab='people', shareThing=null, shareAddEmail='', shareThingQuery='', shareLastView='';
let shareOpen=false, shareMsg='', shareOk=false, shareBusy=false, shareConfirm=null, shareInviteRole='edit', shareMail=null, myListsCache=null, shareSel=new Set(), shareOpenPerson=null, shareQuery='', sharePickQuery='';
// my own lists, to choose which ones each person can open
// my lists that can be shared (the Reminders page can't: one reminder at a time is shared from its edit sheet)
function myOwnLists(){ return (owner===uid ? allLists() : (myListsCache||[])).filter(l=>!l.builtIn); }
// false while my lists are still on their way, when an empty myOwnLists() doesn't mean there are none
const myListsKnown = () => owner===uid ? listsLoaded : !!myListsCache;
async function loadMyLists(){
  if (owner===uid) return;
  try{
    const snap = await readCollection(collection('ulists/'+uid+'/lists'));
    const md = snap.docs.find(d=>d.id==='main'), mv = md ? (md.data()||{}) : {};
    const out = mv.deleted ? [] : [{id:'main', name:mv.name||t('mainList'), emoji:LIST_ICONS.includes(mv.emoji)?mv.emoji:'🛒', type:mv.type||''}];
    for (const d of snap.docs){ if(d.id==='main') continue; const v=d.data()||{}; out.push({id:d.id, name:String(v.name||t('list')), emoji:LIST_ICONS.includes(v.emoji)?v.emoji:'🛒', type:v.type||'', createdAt:+v.createdAt||0}); }
    myListsCache = sortMyLists(out);
    if (shareOpen) renderSharing();
  }catch(e){}
}
// "Email {name}": the app itself tells someone what they can open, from its own address (server/ShareEmail.cs)
let mailWork='';
function mailButton(name, email){
  const b=el('button','btn btn-soft share-mail','✉️ '+t('emailThem',{name}).trim()); b.type='button';
  if (mailWork===email) busyLook(b, t('mailSending'));
  b.onclick=async()=>{
    if (mailWork) return;
    mailWork=email; renderSharing('');
    let msg, ok=false;
    try{ await buttonWork(sendShareEmail(email, lang)); ok=true; msg=t('mailSent',{email}); }
    catch(e){ const c=(e&&e.code)||''; msg=t(c==='email-unavailable' ? 'mailOff' : c.includes('too-many') ? 'mailMany' : c.includes('network') ? 'errNet' : 'mailFail'); }
    mailWork='';
    if (ok) shareMail=null;
    if (shareOpen) renderSharing(msg, ok);
  };
  return b;
}
const ICON = {
  close:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  mail:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  ok:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 10"/></svg>',
  err:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>',
  check:'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  eye:'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  pencil:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  chev:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  search:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  people:'<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.3c2.4.1 4.3 1.8 4.8 4.7"/></svg>'
};
function iconEl(name){ const s=document.createElement('span'); s.style.display='inline-flex'; s.innerHTML=ICON[name]; return s; }
function avatarColor(seed){ let h=0; for(const ch of String(seed)) h=(h*31+ch.charCodeAt(0))>>>0; return `hsl(${h%360} 45% 42%)`; }
function initialsOf(name){ return String(name||'?').trim().split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase() || '?'; }
function sharePeople(){
  const map=new Map();
  for (const [fid,fname] of Object.entries(myMembers)) map.set(fid,{uid:fid, name:String(fname||t('someone')), email:String(memberEmails[fid]||''), canEditMine:true, access:myAccess[fid]||{}, sharedWithMe:false});
  for (const p of sharedWithMe){ if(!sharesWithMe(p) && !myMembers[p.uid]) continue; const x=map.get(p.uid)||{uid:p.uid, name:p.name, email:'', canEditMine:false, access:{}}; x.name=p.name||x.name; x.email=p.email||x.email; x.sharedWithMe=sharesWithMe(p); map.set(p.uid,x); }
  // invited by email, no account yet
  for (const [em,inv] of Object.entries(myInvites||{})){ if(!inv) continue; const id='invite:'+em; map.set(id,{uid:id, name:em, email:'', inviteEmail:em, pending:true, canEditMine:true, access:inv.lists||{}, sharedWithMe:false}); }
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name, lang));
}
function closeSharing(){ shareOpen=false; shareMsg=''; shareConfirm=null; peopleCache.clear();   // who may edit may have changed: "Who gets it" and "Paid by" ask again
  const s=$('shareSheet'); if(s) s.remove(); document.removeEventListener('keydown', shareKeys); document.body.classList.remove('spage'); setShareTab(); }
// v135: with the tabs at the bottom, Sharing is a page of its own like My pocket and Reminders: its tab lights up, the others don't
function setShareTab(){
  const sb=$('shareBtn'), tabbed=document.body.classList.contains('tabs'); if (!sb || !tabbed) return;
  sb.classList.toggle('on', shareOpen); sb.setAttribute('aria-current', shareOpen?'page':'false');
  if (shareOpen) for (const id of ['tabHome','remBtn']){ const b=$(id); if (b){ b.classList.remove('on'); b.setAttribute('aria-current','false'); } }
}
function shareKeys(e){ if(e.key==='Escape') closeSharing(); }
function openSharing(){ if (shareOpen && $('shareSheet')){ if (shareView!=='list'){ shareView='list'; shareMsg=''; shareMail=null; renderSharing(); } return; } shareOpen=true; shareView='list'; shareTab='people'; shareThing=null; shareAddEmail=''; shareThingQuery=''; shareMsg=''; shareConfirm=null; shareInviteRole='edit'; shareMail=null; shareOpenPerson=null; shareQuery=''; sharePickQuery=''; shareSel=new Set(owner===uid && hasList() && !(curList()||{}).builtIn ? [listId] : []); loadMyLists(); document.addEventListener('keydown', shareKeys); renderSharing(); }
// my lists and my notebooks, kept apart so each shows under its own heading
function shareGroups(){
  const mine=myOwnLists();
  return [['grpLists', mine.filter(isChecklist)], ['grpNotebooks', mine.filter(l=>l.type==='notes')], ['grpBudgets', mine.filter(l=>l.type==='budget')], ['grpSplits', mine.filter(l=>l.type==='split')], ['grpWeights', mine.filter(l=>l.type==='weight')], ['grpCollects', mine.filter(l=>l.type==='collect')], ['grpCircles', mine.filter(l=>l.type==='circle')], ['grpContacts', mine.filter(l=>l.type==='contacts')]].filter(g=>g[1].length);
}
// “A”, “B” as one {list} value for the messages
const joinNames = ls => ls.map(l=>l.name).join(t('listSep'));
function renderSharing(msg, ok){
  if(!shareOpen) return;
  if(msg!==undefined){ shareMsg=msg; shareOk=!!ok; }
  let wrap=$('shareSheet');
  const keepEmail = wrap ? (wrap.querySelector('#shareEmail')||{}).value||'' : '';
  const viewKey = shareView+':'+(shareView==='person'?shareOpenPerson:shareView==='thing'?shareThing:shareView==='list'?shareTab:'');
  const scroll = wrap ? (wrap.querySelector('.share-body')||{}).scrollTop||0 : 0;
  const asPage=document.body.classList.contains('tabs');
  if(!wrap){ wrap=el('div','sheet share-sheet'+(asPage?' share-page':'')); wrap.id='shareSheet'; wrap.onclick=e=>{ if(e.target===wrap && !asPage) closeSharing(); }; document.body.appendChild(wrap); }
  document.body.classList.toggle('spage', asPage); setShareTab();
  wrap.innerHTML='';
  const panel=el('div','share-panel'); panel.setAttribute('aria-labelledby','shareTitle');
  if (asPage) panel.setAttribute('role','region'); else { panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.appendChild(el('div','share-grab')); }

  // header
  const head=el('div','share-head'); const ttl=el('div','ttl');
  const h=el('h3',null,t('shareTitle')); h.id='shareTitle'; ttl.append(h, el('p',null,t('shareSub')));
  const x=document.createElement('button'); x.className='icon-btn'; x.type='button'; x.setAttribute('aria-label',t('close')); x.innerHTML=ICON.close; x.onclick=closeSharing;
  if (asPage){
    // a page: ‹ back to where you were, and the title like the Reminders page
    const bk=el('button','page-back share-back','‹'); bk.type='button'; bk.id='shareBack'; bk.setAttribute('aria-label',t('close')); bk.onclick=closeSharing;
    head.append(bk, ttl); h.prepend(el('span','share-h-ic')); h.querySelector('.share-h-ic').innerHTML=ICON.people;
  } else head.append(ttl,x);
  panel.appendChild(head);

  const body=el('div','share-body');
  const groups=shareGroups();
  const people=sharePeople();
  const mine=myOwnLists(), mineIds=new Set(mine.map(l=>l.id));
  // what each person can open of mine (only lists I still have)
  const accOf = p => Object.keys(p.access||{}).filter(id=>!mine.length || mineIds.has(id));
  // a sub-page (Share with someone, a person, one of my things): ‹ back to the tabs, and its title
  // a sub-page (Share with someone, a person, one of my things) takes over the page title, and ‹ goes back to the tabs
  const subHead = (title, sub, ic) => {
    h.textContent=''; if (ic) h.appendChild(ic); h.appendChild(document.createTextNode(title)); h.classList.add('sub');
    const pp=ttl.querySelector('p'); if (pp) pp.textContent=sub||'';
    const bk=$('shareBack') || head.querySelector('.share-back'); if (bk){ bk.id='shareSubBack'; bk.setAttribute('aria-label',t('back')); bk.onclick=()=>{ shareView='list'; shareConfirm=null; shareMsg=''; shareMail=null; renderSharing(); }; }
  };
  const alertEl = (noMail) => {
    if (!shareMsg && !shareMail) return;
    if (shareMsg){ const a=el('div','share-alert '+(shareOk?'ok':'err')); a.setAttribute('role','status'); a.appendChild(iconEl(shareOk?'ok':'err')); a.appendChild(el('span','msg',shareMsg)); body.appendChild(a); }
    if (shareMail && !noMail){ const m=mailButton(shareMail.name||shareMail.email, shareMail.email); m.id='shareMailBtn'; body.appendChild(m); }
  };
  // None / View / Edit for one person on one of my lists
  const roleSeg = (p, l, cur) => {
    const seg=el('div','seg'); seg.setAttribute('role','radiogroup'); seg.setAttribute('aria-label',t('accessFor',{list:l.name}));
    for(const [val,lab] of [['',t('accNone')],['view',t('accView')],['edit',t('accEdit')]]){
      const b=el('button','seg-b'+(cur===val?' on':''),lab); b.type='button'; b.dataset.role=val||'none';
      b.setAttribute('role','radio'); b.setAttribute('aria-checked',cur===val?'true':'false');
      b.onclick=()=>{ if(cur===val) return; if(p.pending) setInviteAccess(p.inviteEmail,l,val); else setListAccess(p.uid,p.name,p.email,l,val); };
      const w=shareWork;
      if(w && w.kind==='role' && w.who===p.uid && w.list===l.id){ b.disabled=true; b.classList.toggle('on', w.role===val); if(w.role===val) busyLook(b, lab); }
      seg.appendChild(b);
    }
    return seg;
  };
  const avatar = (p, cls) => { const av=el('div',cls||'avatar',initialsOf(p.name)); av.style.background=avatarColor(p.uid); av.setAttribute('aria-hidden','true'); return av; };
  const kindOf = l => { const k='newKind'+kindK(l.type); return has(k) ? t(k) : ''; };
  const person = shareView==='person' ? people.find(p=>p.uid===shareOpenPerson) : null;
  const thing = shareView==='thing' ? mine.find(l=>l.id===shareThing) : null;
  // a person or thing not (yet) known, e.g. an invite on its way: show the tabs meanwhile
  const view = (shareView==='person' && !person) || (shareView==='thing' && !thing) ? 'list' : shareView;

  if (view==='add'){
    // ---- Share with someone: 1 who, 2 what, 3 what they can do, then one button ----
    subHead(t('shareNew'), groups.length ? t('shareLead') : '');
    alertEl();
    if (!groups.length){
      // v169: nothing to share yet: no form (it added a person who could open nothing), but why, and a way to make something
      if (!myListsKnown()) body.appendChild(loadingBlock(t('loadingLists')));
      else {
        const e=el('section','share-card share-empty'); e.id='shareNothing';
        const ic=el('div','ic'); ic.innerHTML=ICON.people;
        const b=el('button','btn btn-primary share-go',t('createFirst')); b.type='button'; b.id='shareCreateFirst'; b.setAttribute('aria-haspopup','dialog');
        b.onclick=()=>{ closeSharing(); if (owner!==uid) openList(uid); openNewMenu(); };
        e.append(ic, el('b',null,t('nothingToShare')), el('p',null,t('nothingToShareHint')), b);
        body.appendChild(e);
      }
    } else {
    const card=el('section','share-card share-add'); card.id='shareAdd';
    const form=document.createElement('form'); form.className='share-form'; form.noValidate=true;
    form.appendChild(el('div','share-q',t('shareStepWho')));
    const field=el('label','share-field'); field.appendChild(iconEl('mail'));
    const inp=document.createElement('input'); inp.id='shareEmail'; inp.type='email'; inp.placeholder='name@example.com'; inp.value=keepEmail||shareAddEmail; inp.autocomplete='off'; inp.inputMode='email'; inp.setAttribute('aria-label',t('memberEmail'));
    inp.oninput=()=>{ shareAddEmail=inp.value; for (const c of form.querySelectorAll('.share-who .chip')) c.classList.toggle('on', c.dataset.email===inp.value.trim().toLowerCase()); };
    field.appendChild(inp); form.appendChild(field);
    // people I already share with: one tap fills their email
    const known=people.filter(p=>p.canEditMine && (p.email||p.inviteEmail));
    if (known.length){
      const w=el('div','chips share-who'); w.setAttribute('role','group'); w.setAttribute('aria-label',t('members'));
      for (const p of known){ const em=(p.email||p.inviteEmail).toLowerCase(); const c=el('button','chip'+(inp.value.trim().toLowerCase()===em?' on':''),p.pending?em:p.name); c.type='button'; c.dataset.email=em;
        c.onclick=()=>{ inp.value=em; shareAddEmail=em; inp.oninput(); }; w.appendChild(c); }
      form.appendChild(w);
    }
    form.appendChild(el('div','share-q',t('shareStepWhat')));
    if(mine.length>1){
      const sf=el('label','share-field share-search'); sf.appendChild(iconEl('search'));
      const q=document.createElement('input'); q.id='shareListSearch'; q.type='search'; q.placeholder=t('searchWhat'); q.setAttribute('aria-label',t('searchWhat')); q.autocomplete='off'; q.value=sharePickQuery;
      q.oninput=()=>{ sharePickQuery=q.value; filterSharePick(); };
      q.onkeydown=e=>{ if(e.key==='Enter') e.preventDefault(); };
      sf.appendChild(q); form.appendChild(sf);
    }
    const pick=el('div','share-pick'); pick.id='sharePick';
    for(const [gk, ls] of groups){
      const g=el('div','pick-group'); g.setAttribute('role','group'); g.setAttribute('aria-label',t(gk));
      g.appendChild(el('div','acc-h',t(gk)));
      for(const l of ls){
        const on=shareSel.has(l.id);
        const b=el('button','pick'+(on?' on':'')); b.type='button'; b.dataset.list=l.id; b.dataset.find=l.name;
        b.setAttribute('role','checkbox'); b.setAttribute('aria-checked',on?'true':'false');
        const box=el('span','pk-box'); if(on) box.appendChild(iconEl('check'));
        b.append(box, listIcon('span','pk-ic',l.emoji), el('span','pk-nm',l.name));
        b.onclick=()=>{ if(shareSel.has(l.id)) shareSel.delete(l.id); else shareSel.add(l.id); renderSharing(); };
        g.appendChild(b);
      }
      pick.appendChild(g);
    }
    pick.appendChild(el('div','acc-empty share-pick-none hidden',t('noListMatches')));
    form.appendChild(pick);
    form.appendChild(el('div','share-q',t('shareStepRole')));
    const roles=el('div','role-pick'); roles.setAttribute('role','radiogroup'); roles.setAttribute('aria-label',t('pickRole'));
    for (const [val,title,desc] of [['edit',t('canEdit'),t('canEditDesc')],['view',t('viewOnly'),t('viewOnlyDesc')]]){
      const opt=document.createElement('button'); opt.type='button'; opt.className='role-opt'+(shareInviteRole===val?' on':''); opt.dataset.role=val;
      opt.setAttribute('role','radio'); opt.setAttribute('aria-checked', shareInviteRole===val?'true':'false');
      const dot=el('span','dot'); const txt=el('span','txt'); txt.appendChild(el('b',null,title)); txt.appendChild(el('small',null,desc));
      opt.append(dot,txt); opt.onclick=()=>{ shareInviteRole=val; renderSharing(); };
      roles.appendChild(opt);
    }
    form.appendChild(roles);
    if(!shareSel.size) form.appendChild(el('p','share-hint',t('pickNone')));
    const add=document.createElement('button'); add.type='submit'; add.className='btn btn-primary share-go'; add.id='shareAddBtn'; add.disabled=shareBusy;
    if(shareBusy) busyLook(add, t('sharingNow')); else add.textContent=shareSel.size>1 ? t('shareBtnN',{n:shareSel.size}) : t('shareBtn');
    form.appendChild(add);
    form.onsubmit=e=>{ e.preventDefault(); if(!shareBusy) addMember(inp.value); };
    card.appendChild(form);
    body.appendChild(card);
    }
  } else if (view==='person'){
    // ---- one person: what they can open of mine (change or take it away), and more ----
    const p=person;
    subHead(p.pending ? p.inviteEmail : p.name, '');
    alertEl(true);
    const m=el('div','member open person-page'); m.dataset.uid=p.uid;
    const top=el('div','top'); const who=el('div','who2'); who.appendChild(el('div','nm',p.name)); if(p.email||p.inviteEmail) who.appendChild(el('div','em',p.email||p.inviteEmail));
    const nAcc=accOf(p).length, parts=[];
    if(p.pending) parts.push(t('bPending'));
    if(p.canEditMine) parts.push(nAcc ? t(nAcc===1?'canOpenOne':'canOpenN',{n:nAcc}) : t('bNoLists'));
    if(p.sharedWithMe) parts.push(t('bShared'));
    who.appendChild(el('div','sum'+(p.pending?' pending':''),parts.join(' · ')));
    top.append(avatar(p), who); m.appendChild(top);
    const box=el('div','acc-lists');
    if(p.canEditMine && shareConfirm!==p.uid){
      const theirs=groups.map(([gk,ls])=>[gk, ls.filter(l=>(p.access||{})[l.id])]).filter(g=>g[1].length);
      if(!theirs.length) box.appendChild(el('div','acc-empty',t('personNothing',{name:p.pending?p.inviteEmail:p.name})));
      for(const [gk, ls] of theirs){
        box.appendChild(el('div','acc-h',t(gk)));
        for(const l of ls){
          const row=el('div','acc-row'); row.dataset.list=l.id;
          row.append(listIcon('span','acc-ic',l.emoji), el('span','acc-ln',l.name), roleSeg(p, l, (p.access||{})[l.id]||''));
          box.appendChild(row);
        }
      }
      if (groups.length){ const more=el('button','btn btn-soft share-more','+ '+t('shareMoreWith',{name:p.pending?p.inviteEmail:p.name})); more.type='button'; more.id='shareMoreBtn';
        more.onclick=()=>{ shareView='add'; shareAddEmail=(p.email||p.inviteEmail||''); shareSel=new Set(); shareMsg=''; shareMail=null; renderSharing(); }; box.appendChild(more); }
    }
    if(!p.canEditMine) box.appendChild(el('p','acc-empty',t('notMyPeople',{name:p.name})));
    m.appendChild(box);
    if(shareConfirm===p.uid){
      const c=el('div','confirm');
      c.appendChild(el('div',null,p.pending ? t('confirmCancelInvite',{email:p.inviteEmail}) : t('confirmRemove',{name:p.name})));
      const r=el('div','row2');
      const cancel=el('button','btn',t('cancel')); cancel.type='button'; cancel.onclick=()=>{ shareConfirm=null; renderSharing(); };
      const yes=el('button','btn btn-danger-solid',t('remove')); yes.type='button'; yes.onclick=()=>{ if(shareWork && shareWork.kind==='remove' && shareWork.who===p.uid) return; if(p.pending) removeInvite(p.inviteEmail); else removeMember(p.uid,p.name); };
      if(shareWork && shareWork.kind==='remove' && shareWork.who===p.uid){ busyLook(yes, t('removingNow')); cancel.disabled=true; }
      r.append(cancel,yes); c.appendChild(r); m.appendChild(c);
    } else {
      const acts=el('div','acts');
      if(p.canEditMine && nAcc) acts.appendChild(mailButton(p.pending?'':p.name, p.pending?p.inviteEmail:p.email));
      if(p.sharedWithMe){ const o=el('button','btn btn-soft',t('openTheirList')); o.type='button'; o.onclick=()=>{ closeSharing(); openList(p.uid); }; acts.appendChild(o); }
      if(!p.canEditMine){ const s=el('button','btn',t('shareMyList')); s.type='button'; s.onclick=()=>shareBack(p);
        if(shareWork && shareWork.kind==='back' && shareWork.who===p.uid) busyLook(s, t('sharingNow'));
        acts.appendChild(s); }
      acts.appendChild(el('span','sp'));
      if(p.canEditMine){ const rm=el('button','btn btn-danger',t(p.pending?'cancelInvite':'stopSharingAll')); rm.type='button'; rm.onclick=()=>{ shareConfirm=p.uid; renderSharing(); }; acts.appendChild(rm); }
      m.appendChild(acts);
    }
    body.appendChild(m);
  } else if (view==='thing'){
    // ---- one of my things: who can open it, and add someone ----
    const l=thing;
    subHead(l.name, kindOf(l), listIcon('span','th-ic',l.emoji));
    alertEl();
    const sec=el('section','share-card thing-people'); sec.id='shareThing'; sec.dataset.list=l.id;
    sec.appendChild(el('h4',null,t('whoCanOpen')));
    const withIt=people.filter(p=>p.canEditMine && (p.access||{})[l.id]);
    if (!withIt.length) sec.appendChild(el('p','acc-empty',t('onlyYouLong')));
    for (const p of withIt){
      const row=el('div','acc-row acc-person'); row.dataset.uid=p.uid;
      const who=el('div','who2'); who.appendChild(el('div','nm',p.pending?p.inviteEmail:p.name)); if(p.pending) who.appendChild(el('div','em',t('bPending')));
      row.append(avatar(p,'avatar sm'), who, roleSeg(p, l, p.access[l.id]));
      sec.appendChild(row);
    }
    const others=people.filter(p=>p.canEditMine && !(p.access||{})[l.id]);
    if (others.length){
      sec.appendChild(el('div','share-q',t('addSomeone')));
      const w=el('div','chips share-add-who');
      for (const p of others){ const c=el('button','chip add-who','+ '+(p.pending?p.inviteEmail:p.name)); c.type='button'; c.dataset.uid=p.uid;
        c.onclick=()=>{ if(p.pending) setInviteAccess(p.inviteEmail,l,'edit'); else setListAccess(p.uid,p.name,p.email,l,'edit'); }; w.appendChild(c); }
      sec.appendChild(w);
    }
    const nb=el('button','btn btn-primary share-go','+ '+t('shareNewPerson')); nb.type='button'; nb.id='shareThingNew';
    nb.onclick=()=>{ shareView='add'; shareAddEmail=''; shareSel=new Set([l.id]); shareMsg=''; shareMail=null; renderSharing(); };
    sec.appendChild(nb);
    body.appendChild(sec);
  } else {
    // ---- the two tabs: People | My things ----
    const tabs=el('div','share-tabs'); tabs.setAttribute('role','tablist');
    for (const [k,lab] of [['people',t('members')],['things',t('myThings')]]){
      const b=el('button','st-tab'+(shareTab===k?' on':''),lab); b.type='button'; b.dataset.tab=k; b.setAttribute('role','tab'); b.setAttribute('aria-selected',String(shareTab===k));
      b.onclick=()=>{ shareTab=k; shareMsg=''; shareMail=null; renderSharing(); }; tabs.appendChild(b);
    }
    body.appendChild(tabs);
    alertEl();
    if (shareTab==='things'){
      const sf=el('label','share-field share-search'); sf.appendChild(iconEl('search'));
      const q=document.createElement('input'); q.id='shareThingSearch'; q.type='search'; q.placeholder=t('searchWhat'); q.setAttribute('aria-label',t('searchWhat')); q.autocomplete='off'; q.value=shareThingQuery;
      q.oninput=()=>{ shareThingQuery=q.value; filterShareThings(); };
      sf.appendChild(q); body.appendChild(sf);
      const holders = l => people.filter(p=>p.canEditMine && (p.access||{})[l.id]);
      const shared=mine.filter(l=>holders(l).length), alone=mine.filter(l=>!holders(l).length);
      if (!mine.length) body.appendChild(el('div','acc-empty',t('noListsToShare')));
      for (const [key, ls] of [['sharedGroup', shared], ['onlyYouGroup', alone]]){
        if (!ls.length) continue;
        const g=el('section','thing-group'); g.appendChild(el('div','acc-h',t(key)+' · '+ls.length));
        const box=el('div','members things');
        for (const l of ls){
          const r=el('button','thing-row'); r.type='button'; r.dataset.list=l.id; r.dataset.find=l.name+' '+kindOf(l);
          const tx=el('div','who2'); tx.appendChild(el('div','nm',l.name)); tx.appendChild(el('div','em',kindOf(l)));
          r.append(listIcon('span','th-ic',l.emoji), tx);
          const hs=holders(l);
          if (hs.length){ const avs=el('span','avs'); for (const p of hs.slice(0,3)) avs.appendChild(avatar(p,'avatar xs')); if (hs.length>3) avs.appendChild(el('span','avatar xs more','+'+(hs.length-3))); r.appendChild(avs); }
          else r.appendChild(el('span','tag only-you',t('onlyYou')));
          r.appendChild(el('span','chev2','›'));
          r.onclick=()=>{ shareView='thing'; shareThing=l.id; shareMsg=''; shareMail=null; renderSharing(); };
          box.appendChild(r);
        }
        g.appendChild(box); body.appendChild(g);
      }
      body.appendChild(el('div','acc-empty share-thing-none hidden',t('noListMatches')));
    } else {
      const nb=el('button','btn btn-primary share-go share-new','+ '+t('shareNew')); nb.type='button'; nb.id='shareNewBtn';
      nb.onclick=()=>{ shareView='add'; shareAddEmail=''; shareMsg=''; shareMail=null; renderSharing(); setTimeout(()=>{ const i=$('shareEmail'); if(i) i.focus(); },60); };
      body.appendChild(nb);
      const sec=el('section');
      const sh=el('div','share-sec-head'); sh.appendChild(el('h4',null,t('members'))); if(people.length) sh.appendChild(el('span','num',String(people.length)));
      sec.appendChild(sh);
      if(!people.length){
        const e=el('div','members share-empty'); const ic=el('div','ic'); ic.innerHTML=ICON.people; e.appendChild(ic);
        e.appendChild(el('b',null,t('noMembers'))); e.appendChild(document.createTextNode(t('noMembersHint')));
        sec.appendChild(e);
      } else {
        const list=el('div','members');
        if(people.length>3){
          const sf=el('label','share-field share-search'); sf.appendChild(iconEl('search'));
          const q=document.createElement('input'); q.id='sharePeopleSearch'; q.type='search'; q.placeholder=t('searchPeople'); q.setAttribute('aria-label',t('searchPeople')); q.autocomplete='off'; q.value=shareQuery;
          q.oninput=()=>{ shareQuery=q.value; filterSharePeople(); };
          sf.appendChild(q); list.appendChild(sf);
          list.appendChild(el('div','share-nomatch hidden',t('noPeopleMatch')));
        }
        for(const p of people){
          const m=el('div','member'); m.dataset.uid=p.uid; m.dataset.find=p.name+' '+(p.email||p.inviteEmail||'');
          const top=document.createElement('button'); top.type='button'; top.className='top'; top.setAttribute('aria-label',t('personOpen',{name:p.name}));
          top.onclick=()=>{ shareView='person'; shareOpenPerson=p.uid; shareConfirm=null; shareMsg=''; shareMail=null; renderSharing(); };
          const who=el('div','who2'); who.appendChild(el('div','nm',p.name)); if(p.email) who.appendChild(el('div','em',p.email));
          const nAcc=accOf(p).length, parts=[];
          if(p.pending) parts.push(t('bPending'));
          if(p.canEditMine) parts.push(nAcc ? t(nAcc===1?'canOpenOne':'canOpenN',{n:nAcc}) : t('bNoLists'));
          if(p.sharedWithMe) parts.push(t('bShared'));
          who.appendChild(el('div','sum'+(p.pending?' pending':''),parts.join(' · ')));
          top.append(avatar(p),who,el('span','chev2','›')); m.appendChild(top);
          list.appendChild(m);
        }
        sec.appendChild(list);
      }
      body.appendChild(sec);
    }
  }
  body.appendChild(el('p','share-note',t('shareNote')));
  panel.appendChild(body);
  wrap.appendChild(panel);
  filterSharePick(); filterSharePeople(); filterShareThings();
  body.scrollTop = viewKey===shareLastView ? scroll : 0; shareLastView=viewKey;
}
function filterSharePick(){
  const pick=$('sharePick'); if(!pick) return;
  let shown=0;
  for(const g of pick.querySelectorAll('.pick-group')){
    let n=0;
    // ticked ones always stay visible, so a search never hides what's about to be shared
    for(const b of g.querySelectorAll('.pick')){ const ok=!sharePickQuery.trim() || b.classList.contains('on') || matches(b.dataset.find||'', sharePickQuery); b.classList.toggle('hidden',!ok); if(ok) n++; }
    g.classList.toggle('hidden',!n); shown+=n;
  }
  const none=pick.querySelector('.share-pick-none'); if(none) none.classList.toggle('hidden', !!shown);
}
function filterShareThings(){
  const wrap=$('shareSheet'); if(!wrap) return;
  let shown=0;
  for (const g of wrap.querySelectorAll('.thing-group')){ let n=0;
    for (const r of g.querySelectorAll('.thing-row')){ const ok=!shareThingQuery.trim() || matches(r.dataset.find||'', shareThingQuery); r.classList.toggle('hidden',!ok); if(ok) n++; }
    g.classList.toggle('hidden',!n); shown+=n; }
  const none=wrap.querySelector('.share-thing-none'); if(none) none.classList.toggle('hidden', !!shown || !wrap.querySelector('.thing-group'));
}
function filterSharePeople(){
  const wrap=$('shareSheet'); if(!wrap) return;
  let shown=0;
  for(const m of wrap.querySelectorAll('.member')){
    const ok=!shareQuery.trim() || matches(m.dataset.find||'', shareQuery);
    m.classList.toggle('hidden', !ok); if(ok) shown++;
  }
  const none=wrap.querySelector('.share-nomatch'); if(none) none.classList.toggle('hidden', !!shown);
}
// the Share button: give this email the chosen lists and notebooks, whether they're new, already one of my people, or already invited
async function addMember(email){
  email=(email||'').trim().toLowerCase();
  if(!email || !isEmail(email)) return renderSharing(t('errEmail'));
  if(email===myEmail) return renderSharing(t('fOwn'));
  if(!shareGroups().length) return renderSharing('');   // the last one was deleted meanwhile
  const sel=myOwnLists().filter(l=>shareSel.has(l.id));
  const known=sharePeople().find(p=>p.canEditMine && !p.pending && p.email===email);
  const invited=!!myInvites[email];
  if((known || invited) && !sel.length) return renderSharing(t('fPickFirst',{name:known?known.name:email}));
  shareBusy=true; renderSharing('');
  await buttonWork(known ? giveAccess({uid:known.uid, name:known.name, email}, sel, shareInviteRole)
    : invited ? giveAccess({email, pending:true}, sel, shareInviteRole)
    : addPerson({email}, sel, shareInviteRole));
  shareBusy=false; renderSharing();
}
// set one role on several of my lists for a person (or an invite) who is already on my People list
async function giveAccess(who, sel, role){
  role = role==='view' ? 'view' : 'edit';
  try{
    for(const l of sel){
      if(who.pending) await serverAct('invite.setAccess', {email:who.email, list:l.id, role});
      else await serverAct('share.setAccess', {uid:who.uid, list:l.id, role});
    }
  }catch(e){ return renderSharing(t('fRoleFail')); }
  const i=$('shareEmail'); if(i) i.value='';
  shareOpenPerson = who.pending ? 'invite:'+who.email : who.uid; shareView='person'; shareAddEmail='';
  shareMail = {name:who.pending?'':who.name, email:who.email, grants:sel.map(l=>({name:l.name, emoji:l.emoji, role})), pending:!!who.pending};
  renderSharing(t(role==='view'?'fListView':'fListEdit',{name:who.pending?who.email:(who.name||t('they')), list:joinNames(sel)}), true);
}
// add someone new (by email, or by account when sharing back): the server shares the first chosen list with them
// if they have an account, or saves an invite for their email if not; the rest are given one by one
async function addPerson(who, sel, role){
  role = role==='view' ? 'view' : 'edit';
  sel = sel || [];
  let r;
  try{ r = await serverAct('share.add', {...who, role, ...(sel[0] ? {list:sel[0].id} : {})}); }
  catch(e){
    const c = e && e.code;
    if (c==='already-member') return renderSharing(t('fAlready',{name:t('they')}), true);
    if (c==='already-invited') return renderSharing(t('fAlreadyInvited',{email:who.email}), true);
    if (c==='own-email') return renderSharing(t('fOwn'));
    if (c==='invalid-email') return renderSharing(t('errEmail'));
    return renderSharing(t(who.uid ? 'fShareFail' : 'fAddFail'));
  }
  const i=$('shareEmail'); if(i && !who.uid) i.value='';
  const pending = !!(r && r.kind==='invited');
  const email = (r && r.email) || who.email || '';
  const fid = pending ? 'invite:'+email : ((r && r.uid) || who.uid);
  const fname = (r && r.name) || who.name || '';
  try{
    for(const l of sel.slice(1)){
      if(pending) await serverAct('invite.setAccess', {email, list:l.id, role});
      else await serverAct('share.setAccess', {uid:fid, list:l.id, role});
    }
  }catch(e){ return renderSharing(t('fRoleFail')); }
  shareOpenPerson = fid; shareView='person'; shareAddEmail='';
  shareMail = sel.length ? {name:pending?'':fname, email, grants:sel.map(l=>({name:l.name, emoji:l.emoji, role})), pending} : null;
  if (pending) return renderSharing(sel.length ? t('fInvited',{email, list:joinNames(sel)}) : t('fInvitedNone',{email}), true);
  renderSharing(sel.length ? t(role==='view'?'fListView':'fListEdit',{name:fname||t('they'), list:joinNames(sel)}) : t('fAdded',{name:fname||t('they')}), true);
}
// "Share my lists" with someone who shares with me
async function shareBack(p){
  if(shareWork && shareWork.kind==='back' && shareWork.who===p.uid) return;
  const work=shareWork={kind:'back', who:p.uid}; renderSharing();
  await buttonWork(addPerson({uid:p.uid, name:p.name, email:p.email}, []));
  if(shareWork===work){ shareWork=null; renderSharing(); }
}
// runs one sharing change with its button showing it's busy
async function shareStep(work, run){
  shareWork=work; renderSharing();
  try{ return await buttonWork(run()); } finally { if(shareWork===work) shareWork=null; }
}
async function setInviteAccess(email, l, role){
  try{
    await shareStep({kind:'role', who:'invite:'+email, list:l.id, role:role||''}, ()=>serverAct('invite.setAccess', {email, list:l.id, role:role||null}));
    shareMail = role ? {name:'', email, grants:[{name:l.name, emoji:l.emoji, role}], pending:true} : null;
    renderSharing(t(!role?'fListNone':role==='view'?'fListView':'fListEdit',{name:email, list:l.name}), true);
  }catch(e){ renderSharing(t('fRoleFail')); }
}
async function removeInvite(email){
  try{
    await shareStep({kind:'remove', who:'invite:'+email}, ()=>serverAct('invite.remove', {email}));
    shareConfirm=null; shareMail=null; shareView='list'; renderSharing(t('fInviteRemoved',{email}), true);
  }catch(e){ shareConfirm=null; renderSharing(t('fRemoveFail')); }
}
// once an invited person has registered, the server turns their invite into a normal member (same lists, same roles)
const invitesChecked = new Set();
async function settleInvites(){
  const fresh = Object.keys(myInvites||{}).filter(em=>!invitesChecked.has(em));
  if (!fresh.length) return;
  fresh.forEach(em=>invitesChecked.add(em));
  try{ await serverAct('invites.settle', {}); }catch(e){ fresh.forEach(em=>invitesChecked.delete(em)); }
}
async function setListAccess(fid, fname, femail, l, role){
  try{
    await shareStep({kind:'role', who:fid, list:l.id, role:role||''}, ()=>serverAct('share.setAccess', {uid:fid, list:l.id, role:role||null}));
    shareMail = role ? {name:fname, email:femail, grants:[{name:l.name, emoji:l.emoji, role}]} : null;
    renderSharing(t(!role?'fListNone':role==='view'?'fListView':'fListEdit',{name:fname||t('they'), list:l.name}), true);
  }catch(e){ renderSharing(t('fRoleFail')); }
}
async function removeMember(fid, fname){
  try{
    await shareStep({kind:'remove', who:fid}, ()=>serverAct('member.remove', {uid:fid}));
    shareConfirm=null; shareMail=null; shareView='list'; renderSharing(t('fRemoved',{name:fname||t('they')}), true);
  }catch(e){ shareConfirm=null; renderSharing(t('fRemoveFail')); }
}

// combine what people shared with me directly and what they invited my email to before I registered
function applyShared(){
  const key = o => JSON.stringify(((sharedWithMe.find(x=>x.uid===o)||{}).lists)||{});
  const before = owner && owner!==uid ? key(owner) : null;
  const all = new Map();
  for (const x of invDocs) all.set(x.uid, x);
  for (const x of swDocs){ const i=all.get(x.uid); all.set(x.uid, i ? {...x, lists:{...i.lists, ...x.lists}} : x); }
  sharedWithMe = [...all.values()];
  if (!swLoaded || !invLoaded) return;   // wait for both
  // someone else's list opened before we knew what they share (after a reload) is opened again now
  const firstTime = !sharedLoaded;
  sharedLoaded = true;
  if (openInvite && invDocs.length && !swCache && !invCache){
    // just arrived from an invite link: open the list they were invited to
    openInvite = false;
    const p = invDocs[0], lid = p.lists.main ? 'main' : Object.keys(p.lists)[0];
    if (owner!==p.uid) openList(p.uid, lid);
  } else if (owner && owner!==uid){
    const p = sharedWithMe.find(x=>x.uid===owner);
    if (!sharesWithMe(p)){ if (!swCache && !invCache){ openList(uid); setStatus(t('noAccess'), true); } }
    else if (firstTime || key(owner)!==before) openList(owner, listId);   // what they share with me changed
  }
  renderSwitcher(); renderLists(); if(shareOpen) renderSharing(); if(owner && (owner!==uid || (homeView && hasList())) && !editing) render();
}

// ---- notifications: tapping one opens the list, notebook or note it is about ----
let pendingNote=null;   // {owner, list, id}: a note to open once its notebook has arrived
function openFromInbox(e){
  if (!e || !e.owner || !e.list || ['unshared','listDeleted','removed'].includes(e.kind)) return;
  pendingNote = e.note && e.kind!=='noteDeleted' ? {owner:e.owner, list:e.list, id:e.note} : null;
  if (noteEd) closeNote(true);
  if (e.owner===owner && e.list===listId){
    if (pendingNote && notes.has(pendingNote.id)){ const id=pendingNote.id; pendingNote=null; openNote(id); }
    return;
  }
  openList(e.owner, e.list);
}

// a phone notification tapped while the app is already open (sw.js 'notificationclick')
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev=>{
  const m=String((ev.data&&ev.data.open)||'').match(/^([\w-]{1,128}):([\w-]{1,128})$/);
  if (m && uid) openFromInbox({ owner:m[1], list:m[2], kind:'due' });
});
// ---- boot ----
// the opening screen in index.html stays until we know whether someone is signed in
function hideSplash(){ const s=$('splash'); if(!s) return; s.classList.add('gone'); setTimeout(()=>s.remove(),250); }
renderCatPick(); render();
(async ()=>{
  const invitedEmail = (new URLSearchParams(location.search).get('invite')||'').trim().toLowerCase();
  if (invitedEmail) openInvite = true;
  const openAsked = (new URLSearchParams(location.search).get('open')||'').match(/^([\w-]{1,128}):([\w-]{1,128})$/);
  const signInAsked = new URLSearchParams(location.search).has('signin');   // from new-password/
  if (location.hash || location.search) window.history.replaceState(null,'',location.pathname);
  let started = false;

  onUserChanged(async user=>{
    hideSplash();
    if (!user){ if(!started){ showLanding(invitedEmail); if (signInAsked){ setAuthMode('signin'); $('authForm').scrollIntoView({block:'center'}); } } return; }
    if (started) return; started = true;
    $('auth').classList.add('hidden');
    uid = user.uid; myEmail = (user.email||'').toLowerCase();
    newAccount = !!window._pendingName;
    me = window._pendingName || user.displayName || myEmail.split('@')[0] || 'Me';
    names[me] = me;
    // make sure my profile + email lookup exist
    serverAct('profile.ensure', {}).catch(()=>{});
    addToolbar();
    onPending(pendingChanged);
    startInbox({ uid, open: openFromInbox, toast: msg=>{ if (msg) setStatus(msg); }, showing: (o, l)=>o===owner && l===listId });
    listen(doc('users/'+uid+'/templates/all'), s=>{ const d=s.exists()?s.data():{}; templates=Object.entries(d.t||{}).filter(([,v])=>v&&v.name).map(([id,v])=>({id, name:String(v.name), emoji:String(v.emoji||'🛒'), type:TYPES[v.type]&&!TYPES[v.type].notes&&!TYPES[v.type].budget?v.type:'shopping', n:(v.items||[]).length, at:+v.at||0})).sort((a,b)=>a.name.localeCompare(b.name, lang)); if (listSheet) renderListSheet(); }, ()=>{});
    listen(doc('users/'+uid+'/home/pins'), s=>{ const d=s.exists()?s.data():{}; pins=Object.fromEntries(Object.entries(d.p||{}).filter(([,v])=>+v>0)); pinsChanged(); }, ()=>{});
    listen(doc('users/'+uid), s=>{ const d=s.exists()?s.data():{}; myMembers={...(d.family||{}), ...(d.members||{})}; memberEmails={...(d.familyEmails||{}), ...(d.memberEmails||{})}; myAccess=d.access||{}; myInvites=d.invites||{}; renderSwitcher(); if(shareOpen) renderSharing(); if (homeView && hasList() && owner===uid) render(); settleInvites(); }, ()=>{});
    const parseShare = d => { const v=d.data()||{}; const ls={}; for (const [k,r] of Object.entries(v.lists||{})) if(r==='edit'||r==='view') ls[k]=r;
      return {uid:d.id, name:String(v.name||t('someone')), email:String(v.email||''), lists:ls}; };
    listen(collection('users/'+uid+'/sharedWithMe'), s=>{ swDocs=s.docs.map(parseShare); swLoaded=true; swCache=!!(s.metadata && s.metadata.fromCache); applyShared(); }, ()=>{ swLoaded=true; applyShared(); });
    if (myEmail) listen(collection('invites/'+myEmail+'/from'), s=>{ invDocs=s.docs.map(parseShare).filter(sharesWithMe); invLoaded=true; invCache=!!(s.metadata && s.metadata.fromCache); applyShared(); }, ()=>{ invDocs=[]; invLoaded=true; applyShared(); });
    else invLoaded=true;
    refreshPush();
    const last = store('listsOwner');
    if (openAsked) openList(openAsked[1], openAsked[2]);
    else openList(last && last!==uid ? last : uid);
  });
})();
