// The app's data, kept in Firebase's Firestore by the app's server.
// Reading: doc(), collection(), readDoc(), readCollection() and listen() for live updates.
// Changes are named server actions: act('item.tick', {...}, ops). The server checks and applies them;
// `ops` only say how the records should look on this phone until the server confirms. So:
//  - changes show at once on this phone and are sent to the server in order, even after being offline
//    (unsent actions are kept in localStorage and sent when the connection is back);
//  - the last data seen is kept, so lists open offline; snapshots say fromCache until the server answers;
//  - other people's changes arrive live (the server says which document changed; we fetch it).
import { token, currentUser, sessionEnded } from './account.js?v=175';
import { track } from './loading-feedback.js?v=175';

const SIGNALR = 'https://cdnjs.cloudflare.com/ajax/libs/microsoft-signalr/8.0.7/signalr.min.js';

// ---------- small helpers ----------
const ls = {
  get(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
const isDel = v => v && typeof v === 'object' && !Array.isArray(v) && v.$delete === true && Object.keys(v).length === 1;
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
const parentOf = p => p.slice(0, p.lastIndexOf('/'));
const idOf = p => p.slice(p.lastIndexOf('/') + 1);
const err = (code, msg) => Object.assign(new Error(msg || code), { code });
const me = () => (currentUser() || {}).uid || 'anon';
const ckey = p => 'sl.c:' + me() + ':' + p;          // cached document / collection
const OUTBOX = () => 'sl.act:' + me();               // unsent actions

// The same write rules as the server (server/Data/DocMerge.cs)
function strip(o) { const r = {}; for (const [k, v] of Object.entries(o)) { if (isDel(v)) continue; r[k] = isMap(v) ? strip(v) : clone(v); } return r; }
function mergeInto(t, s) {
  for (const [k, v] of Object.entries(s)) {
    if (isDel(v)) { delete t[k]; continue; }
    if (isMap(v)) { if (!isMap(t[k])) t[k] = {}; mergeInto(t[k], v); }
    else t[k] = clone(v);
  }
}
function applyOp(cur, op) {
  switch (op.op) {
    case 'set': return strip(op.data);
    case 'merge': { const r = clone(cur) || {}; mergeInto(r, op.data); return r; }
    case 'update': { if (!cur) return cur; const r = clone(cur); for (const [k, v] of Object.entries(op.data)) { if (isDel(v)) delete r[k]; else r[k] = isMap(v) ? strip(v) : clone(v); } return r; }
    case 'delete': return null;
  }
  return cur;
}

// ---------- refs ----------
/** Marks a field for removal in a merge or update. */
export function removeField() { return { $delete: true }; }

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function autoId() { const a = crypto.getRandomValues(new Uint8Array(20)); let s = ''; for (const b of a) s += ABC[b % 62]; return s; }

export function collection(path) { return { type: 'collection', path, id: idOf(path) }; }
/** doc('a/b'), doc('a', 'b'), or doc(collection('a')) for a new document with a fresh id. */
export function doc(pathOrCol, id) {
  let path = pathOrCol;
  if (pathOrCol && pathOrCol.type === 'collection') path = pathOrCol.path + '/' + (id === undefined ? autoId() : id);
  else if (id !== undefined) path = path + '/' + id;
  return { type: 'doc', path, id: idOf(path) };
}

// ---------- cache ----------
// documents: {exists, data}; collections: [{id, data}]
const docCache = p => ls.get(ckey(p));
const colCache = p => ls.get(ckey(p));

function saveServerDoc(path, data) { ls.set(ckey(path), { exists: data != null, data }); }
// what this phone should show: the server's data with unsent changes on top
const pendingOps = () => outbox.flatMap(a => a.ops || []);
function pendingFor(path) { return pendingOps().filter(o => o.path === path); }
function viewDoc(path) {
  const c = docCache(path);
  let data = c ? c.data : null;
  const pend = pendingFor(path);
  for (const o of pend) data = applyOp(data, o);
  return { known: !!c || pend.length > 0, data, pending: pend.length > 0 };
}
function viewCol(path) {
  const c = colCache(path);
  const byId = new Map((c || []).map(d => [d.id, d.data]));
  let pending = false;
  for (const o of pendingOps()) {
    if (parentOf(o.path) !== path) continue;
    pending = true;
    const id = idOf(o.path);
    const cur = byId.has(id) ? byId.get(id) : (docCache(o.path) || {}).data || null;
    const next = applyOp(cur, o);
    if (next == null) byId.delete(id); else byId.set(id, next);
  }
  return { known: !!c, docs: [...byId].map(([id, data]) => ({ id, data })), pending };
}

// ---------- server calls ----------
// quiet: a background refresh nobody is waiting for (someone else changed something), so no loading pill
function api(path, body, quiet) {
  const p = call(path, body);
  return quiet ? p : track(p, path.startsWith('act/') ? 'save' : 'load');
}
async function call(path, body) {
  let res;
  try {
    res = await fetch('api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch (e) { throw err('unavailable', 'offline'); }
  if (res.status === 401) { sessionEnded(); throw err('unauthenticated'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw err(data.code || (res.status >= 500 ? 'unavailable' : 'unknown'));
  return data;
}

// A read can be overtaken: it leaves before a change is done and arrives after it (or after a newer read).
// Each read and each confirmed change gets a number; a read's answer is kept only if nothing newer
// has been saved for that path since it left, so an old answer never hides a change. (A newer read is
// always on its way in that case, because a confirmed change asks for one.)
let tick = 0;
const newest = new Map();   // path -> number of the newest data saved for it
const isNewer = (path, n) => n > (newest.get(path) || 0);
const mark = (path, n) => { if (isNewer(path, n)) newest.set(path, n); };
async function fetchDoc(path, quiet) {
  const n = ++tick;
  const r = await api('doc?path=' + encodeURIComponent(path), undefined, quiet);
  if (!isNewer(path, n)) return;
  mark(path, n); saveServerDoc(path, r.exists ? r.data : null);
}
async function fetchCol(path, quiet) {
  const n = ++tick;
  const r = await api('docs?collection=' + encodeURIComponent(path), undefined, quiet);
  if (!isNewer(path, n)) return;
  mark(path, n);
  ls.set(ckey(path), r.docs.map(d => ({ id: d.id, data: d.data })));
  for (const d of r.docs) { const p = path + '/' + d.id; if (isNewer(p, n)) { mark(p, n); saveServerDoc(p, d.data); } }
}

// ---------- snapshots ----------
function docSnap(path, v, fromCache) {
  return { id: idOf(path), ref: { type: 'doc', path, id: idOf(path) }, exists: () => v.data != null, data: () => clone(v.data) || undefined,
           metadata: { fromCache, hasPendingWrites: v.pending } };
}
function colSnap(v, fromCache) {
  const docs = v.docs.map(d => ({ id: d.id, exists: () => true, data: () => clone(d.data) }));
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), metadata: { fromCache, hasPendingWrites: v.pending } };
}

export async function readDoc(ref) {
  start();
  try { await fetchDoc(ref.path); return docSnap(ref.path, viewDoc(ref.path), false); }
  catch (e) { if (e.code === 'unavailable' && docCache(ref.path)) return docSnap(ref.path, viewDoc(ref.path), true); throw e; }
}
export async function readCollection(ref) {
  start();
  try { await fetchCol(ref.path); return colSnap(viewCol(ref.path), false); }
  catch (e) { if (e.code === 'unavailable' && colCache(ref.path)) return colSnap(viewCol(ref.path), true); throw e; }
}

/** What this phone kept of a document or collection, without asking the server; null if it has no copy. */
export function keptDoc(ref) { start(); const v = viewDoc(ref.path); return v.known ? docSnap(ref.path, v, true) : null; }
export function keptCollection(ref) { start(); const v = viewCol(ref.path); return v.known ? colSnap(v, true) : null; }

const listeners = new Set();
/** Calls next(snapshot) now (from the cache, if known) and on every change; returns a function that stops it. */
export function listen(ref, next, error) {
  start();
  const l = { ref, next, error, fromServer: false, live: true, retry: 0 };
  listeners.add(l);
  const v = ref.type === 'doc' ? viewDoc(ref.path) : viewCol(ref.path);
  if (v.known) queueMicrotask(() => emit(l, true));
  watch(ref.path);
  refresh(l);
  return () => { l.live = false; listeners.delete(l); unwatch(ref.path); };
}
function emit(l, fromCache) {
  if (!l.live) return;
  const p = l.ref.path;
  try { l.next(l.ref.type === 'doc' ? docSnap(p, viewDoc(p), fromCache) : colSnap(viewCol(p), fromCache)); }
  catch (e) { console.error(e); }
}
async function refresh(l, quiet) {
  try {
    await (l.ref.type === 'doc' ? fetchDoc(l.ref.path, quiet) : fetchCol(l.ref.path, quiet));
    l.fromServer = true; l.retry = 0; emit(l, false);
  } catch (e) {
    if (e.code === 'unauthenticated') return;
    if (e.code === 'unavailable') {   // offline, or the server is waking up: keep what we have and try again
      l.retry = Math.min((l.retry || 0) + 1, 6);
      clearTimeout(l.timer); l.timer = setTimeout(() => { if (l.live) refresh(l); }, 2500 * 2 ** (l.retry - 1));
      return;
    }
    if (l.live && l.error) { l.live = false; listeners.delete(l); unwatch(l.ref.path); l.error(e); }
  }
}
// someone changed the document at `path`: refresh everything that shows it
const due = new Map();
function changed(path) {
  for (const l of listeners) {
    const p = l.ref.path;
    if (p !== path && p !== parentOf(path)) continue;
    clearTimeout(due.get(l)); due.set(l, setTimeout(() => { due.delete(l); refresh(l, true); }, 60));
  }
}
function showLocal(path) {
  for (const l of listeners) if (l.ref.path === path || l.ref.path === parentOf(path)) emit(l, !l.fromServer);
}
function refreshAll() { for (const l of listeners) refresh(l); }

// ---------- changes (server actions) ----------
let outbox = [];
// who wants to know how many changes are still waiting to be sent (the "Offline · 3 waiting" pill)
const pendingWatchers = new Set();
export function onPending(fn) { pendingWatchers.add(fn); fn(outbox.length); return () => pendingWatchers.delete(fn); }
function tellPending() { for (const fn of pendingWatchers) try { fn(outbox.length); } catch (e) {} }
const waiting = new Map();   // action id -> {resolve, reject}
let flushing = false;

/**
 * Asks the server to do something. Resolves with the action's result once the server has done it
 * (which can be much later when offline); rejects with {code} if the server refuses it.
 * ops: [{path, op:'set'|'merge'|'update'|'delete', data}] — how this phone shows it meanwhile.
 */
export function act(name, args, ops) {
  start();
  const a = { n: autoId(), name, args: clone(args || {}), ops: clone(ops || []) };
  outbox.push(a); ls.set(OUTBOX(), outbox); tellPending();
  for (const p of new Set(a.ops.map(o => o.path))) showLocal(p);
  const p = new Promise((resolve, reject) => waiting.set(a.n, { resolve, reject }));
  flush();
  return p;
}

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (outbox.length) {
      const a = outbox[0];
      let failure = null, res = null;
      try { res = await api('act/' + encodeURIComponent(a.name), a.args); }
      catch (e) { if (e.code === 'unavailable' || e.code === 'unauthenticated') break; failure = e; }
      outbox.shift(); ls.set(OUTBOX(), outbox); tellPending();
      // done (or refused): keep showing the expected result until the fresh copy arrives, then fetch it
      if (!failure) {
        try {
          for (const o of a.ops) {
            const c = docCache(o.path);
            const next = applyOp(c ? c.data : null, o);
            saveServerDoc(o.path, next);
            const col = colCache(parentOf(o.path));
            if (col) { const rest = col.filter(d => d.id !== idOf(o.path)); if (next != null) rest.push({ id: idOf(o.path), data: next }); ls.set(ckey(parentOf(o.path)), rest); }
          }
        } catch (e) {}
      }
      const w = waiting.get(a.n); waiting.delete(a.n);
      const touched = new Set([...a.ops.map(o => o.path), ...((res && res.changed) || [])]);
      if (!failure) { const n = ++tick; for (const p of touched) { mark(p, n); mark(parentOf(p), n); } }
      for (const p of touched) changed(p);
      if (failure) { if (w) w.reject(failure); } else if (w) w.resolve(res && res.result);
    }
  } finally { flushing = false; }
}

// ---------- live updates ----------
let hub = null, hubReady = null;
const watched = new Map();   // path -> number of listeners

function loadSignalR() {
  if (window.signalR) return Promise.resolve();
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = SIGNALR; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
}
async function connect() {
  await loadSignalR();
  hub = new signalR.HubConnectionBuilder()
    .withUrl('hub', { accessTokenFactory: () => token() })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
    .build();
  hub.on('changed', changed);
  // a new connection has no watches yet, and may have missed changes while away
  hub.onreconnected(() => { rewatch(); refreshAll(); flush(); });
  hub.onclose(() => { hubReady = null; setTimeout(ensureHub, 15000); });
  await hub.start();
  rewatch();
}
function ensureHub() {
  if (!token()) return Promise.resolve();
  if (!hubReady) hubReady = connect().catch(() => { hubReady = null; setTimeout(ensureHub, 15000); });
  return hubReady;
}
function rewatch() { for (const p of watched.keys()) hub.invoke('Watch', p).catch(() => {}); }
function watch(path) {
  const n = watched.get(path) || 0;
  watched.set(path, n + 1);
  if (n === 0) ensureHub().then(() => { if (hub && hub.state === 'Connected' && watched.has(path)) hub.invoke('Watch', path).catch(() => {}); });
}
function unwatch(path) {
  const n = (watched.get(path) || 1) - 1;
  if (n > 0) { watched.set(path, n); return; }
  watched.delete(path);
  if (hub && hub.state === 'Connected') hub.invoke('Unwatch', path).catch(() => {});
}

// starts once someone is signed in (cache and unsent writes are kept per account)
let started = false;
function start() {
  if (started || !currentUser()) return; started = true;
  outbox = (ls.get(OUTBOX()) || []).filter(a => a && a.name); tellPending();
  ls.del('sl.out:' + me());   // raw writes from the version before server actions can't be sent any more
  addEventListener('online', () => { flush(); refreshAll(); ensureHub(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { flush(); refreshAll(); ensureHub(); } });
  setInterval(() => { if (outbox.length) flush(); }, 15000);
  ensureHub();
  flush();
}

// test hook (tests/data-store.test.js)
// in-app help chat (server/Help/HelpService.cs)
// an action sent straight away, not kept in the offline outbox (photos: too big for this phone's storage)
export function sendNow(name, args) { return api('act/' + encodeURIComponent(name), args).then(r => r && r.result); }
// phone notifications: push/key, push/subscribe, push/unsubscribe, push/test (server/Push/PushApi.cs)
export function pushCall(path, body) { return api('push/' + path, body, true); }
export function askHelp(question, lang, topic) { return api('help', { question, lang, topic }); }
export function helpTopics(lang) { return api('help/topics?lang=' + encodeURIComponent(lang), undefined, true); }

export const _internal = { applyOp, viewCol, viewDoc };
