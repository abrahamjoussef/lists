// In-app notifications: a bell in the top bar with the number of unread ones, and a panel listing what other
// people did on lists and notebooks shared with you (shared with you, items added or ticked off, notes
// written, edited or deleted, sharing stopped). The server writes them (server/Actions/Actions.Inbox.cs) into
// users/{uid}/inbox/feed; this page only reads them and marks them read. New ones that arrive while the app
// is open also show briefly in the status toast.
import { listen, doc, act } from "./data-store.js?v=185";
import { t, lang, dateLocale } from "./translations.js?v=185";
import { inboxEvents, inboxUnread, inboxWhat, inboxFresh } from "./list-logic.js?v=185";
import { iconText } from "./list-types.js?v=185";

const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
function avatarColor(seed){ let h=0; for(const ch of String(seed)) h=(h*31+ch.charCodeAt(0))>>>0; return `hsl(${h%360} 45% 42%)`; }
function initialsOf(name){ return String(name||'?').trim().split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase() || '?'; }

let O = null;          // { uid, open(e), toast(text), showing(owner, list) }
let events = [], path = '', loaded = false;
const seen = new Map();   // id -> at of every event already shown or counted

/** Starts watching my notifications; call once after sign-in. */
export function startInbox(opts){
  O = opts; path = 'users/' + opts.uid + '/inbox/feed';
  listen(doc(path), s => {
    events = inboxEvents(s.exists() ? s.data() : null);
    const fresh = inboxFresh(events, seen);
    for (const e of events) seen.set(e.id, +e.at||0);
    // only what arrives while the app is open: not what was waiting from before
    if (loaded && fresh.length && !inboxOpen()){
      const e = fresh.find(x => !((x.kind==='added' || x.kind==='ticked') && O.showing(x.owner, x.list)));
      if (e) O.toast(plainText(e));
    }
    if (!s.metadata || !s.metadata.fromCache) loaded = true;
    renderBell(); if (inboxOpen()) render();
  }, () => {});
}

/** The bell button for the top bar. */
export function bellButton(){
  const b = el('button','chip bell-btn'); b.type='button'; b.id='bellBtn';
  b.setAttribute('aria-haspopup','dialog'); b.title = t('inboxTitle');
  b.onclick = openInbox;
  setTimeout(renderBell);
  return b;
}
function renderBell(){
  const b = $('bellBtn'); if (!b) return;
  const n = inboxUnread(events);
  b.innerHTML = '';
  const i = el('span','bell-ic'); i.setAttribute('aria-hidden','true'); i.innerHTML = BELL; b.appendChild(i);
  const tab = b.classList.contains('tab');   // v128: in the tab bar it is a tab with its name under it
  if (tab){ i.classList.add('tab-ic'); i.innerHTML = BELL.replace(/width="18" height="18"/, 'width="22" height="22"'); }
  if (n){ const c = el('span','bell-n', n > 99 ? '99+' : String(n)); c.setAttribute('aria-hidden','true'); (tab ? i : b).appendChild(c); }
  if (tab) b.appendChild(el('span','tab-l', t('inboxTitle')));
  b.classList.toggle('has-new', n > 0);
  b.setAttribute('aria-label', n ? t('inboxTitle') + ', ' + t('inboxUnread',{n}) : t('inboxTitle'));
}
const BELL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

export function inboxOpen(){ return !!$('inboxSheet'); }
export function openInbox(){ render(); const x=$('inboxClose'); if (x) x.focus(); }
export function closeInbox(){ const s=$('inboxSheet'); if (s) s.remove(); const b=$('bellBtn'); if (b) b.focus(); }
document.addEventListener('keydown', e => { if (e.key==='Escape' && inboxOpen()) closeInbox(); });

// ---- the words: a sentence with the person's name and the list's name in bold ----
const words = () => ({ more: t('nMore'), and: t('nAnd'), sep: t('nSep') });
function listLabel(e){ return (e.emoji ? iconText(e.emoji) + ' ' : '') + (e.listName || (e.list==='main' ? t('mainList') : t('list'))); }
function sentence(e){
  const nb = !!e.notebook, K = e.reminders ? 'Reminders' : e.collect ? 'Collect' : e.circle ? 'Circle' : e.contacts ? 'Contacts' : e.weight ? 'Weight' : e.split ? 'Split' : e.budget ? 'Budget' : nb ? 'Notebook' : 'List';
  switch (e.kind){
    case 'added': return [t('nAdded'), null];
    case 'ticked': return [t(K==='Collect' || K==='Circle' ? 'nCollectPaid' : 'nTicked'), null];
    case 'payout': return [t('nCirclePayout'), null];
    case 'left': return [t('nCircleLeft'), null];
    case 'noteCreated': return [t('nNoteCreated'), null];
    case 'noteEdited': return [t('nNoteEdited'), null];
    case 'noteRestored': return [t('nNoteRestored'), null];
    case 'noteDeleted': return [t('nNoteDeleted'), null];
    case 'shared': return [t('nShared'+K), t(e.role==='edit' ? 'nRoleEdit' : 'nRoleView')];
    case 'unshared': return [t('nUnshared'+K), null];
    case 'listDeleted': return [t('n'+K+'Deleted'), null];
    case 'listArchived': return [t('n'+K+'Archived'), null];
    case 'listRestored': return [t('n'+K+'Restored'), null];
    case 'removed': return [t('nRemoved'), null];
    case 'assigned': return [t('nAssigned'), null];
    case 'due': return [t(e.list==='reminders' ? 'nDueReminder' : e.reminders ? 'nDueReminders' : 'nDue'), null];
    case 'reminderShared': return [t('nReminderShared'), null];
  }
  return [null, null];
}
function parts(e){
  return { name: String(e.by || t('someone')), list: listLabel(e), what: inboxWhat(e.names, e.n, words()), note: String(e.title || '') || t('untitled') };
}
function plainText(e){
  const [tpl, extra] = sentence(e); if (!tpl) return '';
  const p = parts(e);
  return tpl.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '') + (extra ? '. ' + extra : '');
}
function richText(e){
  const [tpl, extra] = sentence(e), p = parts(e), out = el('div','n-text'); out.dir='auto';
  for (const bit of String(tpl||'').split(/(\{\w+\})/)){
    const m = bit.match(/^\{(\w+)\}$/);
    if (!m) { if (bit) out.appendChild(document.createTextNode(bit)); continue; }
    const v = p[m[1]] ?? '';
    out.appendChild(m[1]==='name' || m[1]==='list' ? el('b', null, v) : document.createTextNode(v));
  }
  if (extra) out.appendChild(document.createTextNode('. ' + extra));
  return out;
}
export function ago(at){
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 45) return t('nNow');
  const rtf = new Intl.RelativeTimeFormat(lang==='ar' ? 'ar-u-nu-latn' : 'en', { numeric: 'auto', style: 'short' });
  if (s < 3600) return rtf.format(-Math.round(s/60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s/3600), 'hour');
  if (s < 7*86400) return rtf.format(-Math.round(s/86400), 'day');
  return new Date(at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });
}
const ICON = { added:'➕', ticked:'✔️', noteCreated:'📝', noteEdited:'✏️', noteRestored:'↩️', noteDeleted:'🗑️', shared:'🤝', unshared:'🚫', listDeleted:'🗑️', removed:'🚫', assigned:'👤', listArchived:'📦', listRestored:'📤', due:'⏰' };

// ---- marking read: shown here at once, saved by the server ----
function markRead(ids){
  const all = ids === 'all', set = new Set(all ? [] : ids);
  const next = events.map(e => (all || set.has(e.id)) && !e.read ? { ...e, read: true } : e);
  if (next.every((e, i) => e === events[i])) return;
  events = next; renderBell(); if (inboxOpen()) render();
  act('inbox.read', all ? { all: true } : { ids: [...set] }, [{ path, op: 'set', data: { events: next } }]).catch(() => {});
}
function clearAll(){
  events = []; renderBell(); render();
  act('inbox.clear', {}, [{ path, op: 'set', data: { events: [] } }]).catch(() => {});
}

function render(){
  let wrap = $('inboxSheet');
  if (!wrap){ wrap = el('div','sheet inbox-sheet'); wrap.id='inboxSheet'; wrap.onclick = e => { if (e.target===wrap) closeInbox(); }; document.body.appendChild(wrap); }
  const keepScroll = wrap.querySelector('.n-list')?.scrollTop || 0;
  wrap.innerHTML = '';
  const box = el('div','box inbox-box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','inboxTitle');
  const head = el('div','help-head');
  const h = el('h3', null, t('inboxTitle')); h.id='inboxTitle';
  const x = el('button','sb-x','✕'); x.type='button'; x.id='inboxClose'; x.setAttribute('aria-label', t('close')); x.onclick = closeInbox;
  head.append(h, x); box.appendChild(head);

  const unread = inboxUnread(events);
  if (events.length){
    const bar = el('div','n-bar');
    bar.appendChild(el('span','n-count', unread ? t('inboxUnread',{n:unread}) : ''));
    const acts = el('div','n-acts');
    if (unread){ const m = el('button','n-act', t('inboxMarkAll')); m.type='button'; m.id='inboxMarkAll'; m.onclick = () => markRead('all'); acts.appendChild(m); }
    const c = el('button','n-act', t('inboxClear')); c.type='button'; c.id='inboxClear'; c.onclick = clearAll; acts.appendChild(c);
    bar.appendChild(acts); box.appendChild(bar);
  }

  const list = el('div','n-list');
  if (!events.length){
    const e = el('div','empty'); e.innerHTML = '<b>🔔</b>'; e.appendChild(document.createTextNode(t('inboxEmpty'))); list.appendChild(e);
  }
  for (const e of events){
    const r = el('button','n-row' + (e.read ? '' : ' unread')); r.type='button'; r.dataset.id = e.id; r.dataset.kind = e.kind;
    // a reminder comes from no one: just the clock
    const due = e.kind==='due', av = el('span','n-av'+(due?' n-due':''), due ? '⏰' : initialsOf(e.by)); av.setAttribute('aria-hidden','true');
    if (!due){ av.style.background = avatarColor(e.byUid || e.by); const ic = el('span','n-ic', ICON[e.kind] || '•'); ic.setAttribute('aria-hidden','true'); av.appendChild(ic); }
    const body = el('div','n-body');
    body.appendChild(richText(e));
    const tm = el('time','n-when', ago(+e.at||0)); tm.dateTime = new Date(+e.at||0).toISOString(); body.appendChild(tm);
    r.append(av, body);
    if (!e.read){ const d = el('span','n-dot'); d.setAttribute('aria-label', t('inboxUnread',{n:1})); r.appendChild(d); }
    r.onclick = () => { markRead([e.id]); closeInbox(); O.open(e); };
    list.appendChild(r);
  }
  box.appendChild(list);
  wrap.appendChild(box);
  list.scrollTop = keepScroll;
}
