// The app's data, kept in Azure SQL by the app's server.
// This module offers the same functions app.js used from Firestore (doc, collection, getDoc, setDoc,
// onSnapshot, ...) with the same behaviour the app relies on:
//  - changes show at once on this phone and are sent to the server in order, even after being offline
//    (unsent changes are kept in localStorage and sent when the connection is back);
//  - the last data seen is kept, so lists open offline; snapshots say fromCache until the server answers;
//  - other people's changes arrive live (the server says which document changed; we fetch it).
import { token, getAuth, sessionEnded } from './account.js?v=30';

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
const me = () => (getAuth().currentUser || {}).uid || 'anon';
const ckey = p => 'sl.c:' + me() + ':' + p;          // cached document / collection
const OUTBOX = () => 'sl.out:' + me();               // unsent writes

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
export function initializeFirestore() { return { type: 'db' }; }
export function persistentLocalCache() { return {}; }
export function deleteField() { return { $delete: true }; }

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function autoId() { const a = crypto.getRandomValues(new Uint8Array(20)); let s = ''; for (const b of a) s += ABC[b % 62]; return s; }

export function collection(_db, path) { return { type: 'collection', path, id: idOf(path) }; }
export function doc(dbOrCol, path, id) {
  if (dbOrCol && dbOrCol.type === 'collection' && path === undefined) path = dbOrCol.path + '/' + autoId();
  else if (id !== undefined) path = path + '/' + id;
  return { type: 'doc', path, id: idOf(path) };
}

// ---------- cache ----------
// documents: {exists, data}; collections: [{id, data}]
const docCache = p => ls.get(ckey(p));
const colCache = p => ls.get(ckey(p));

function saveServerDoc(path, data) { ls.set(ckey(path), { exists: data != null, data }); }
function saveServerCol(path, docs) {
  ls.set(ckey(path), docs.map(d => ({ id: d.id, data: d.data })));
  for (const d of docs) ls.set(ckey(path + '/' + d.id), { exists: true, data: d.data });
}
// what this phone should show: the server's data with unsent changes on top
function pendingFor(path) { return outbox.filter(o => o.path === path); }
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
  for (const o of outbox) {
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
async function api(path, body) {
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

async function fetchDoc(path) { const r = await api('doc?path=' + encodeURIComponent(path)); saveServerDoc(path, r.exists ? r.data : null); }
async function fetchCol(path) { const r = await api('docs?collection=' + encodeURIComponent(path)); saveServerCol(path, r.docs); }

// ---------- snapshots ----------
function docSnap(path, v, fromCache) {
  return { id: idOf(path), ref: { type: 'doc', path, id: idOf(path) }, exists: () => v.data != null, data: () => clone(v.data) || undefined,
           metadata: { fromCache, hasPendingWrites: v.pending } };
}
function colSnap(v, fromCache) {
  const docs = v.docs.map(d => ({ id: d.id, exists: () => true, data: () => clone(d.data) }));
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), metadata: { fromCache, hasPendingWrites: v.pending } };
}

export async function getDoc(ref) {
  start();
  try { await fetchDoc(ref.path); return docSnap(ref.path, viewDoc(ref.path), false); }
  catch (e) { if (e.code === 'unavailable' && docCache(ref.path)) return docSnap(ref.path, viewDoc(ref.path), true); throw e; }
}
export async function getDocs(ref) {
  start();
  try { await fetchCol(ref.path); return colSnap(viewCol(ref.path), false); }
  catch (e) { if (e.code === 'unavailable' && colCache(ref.path)) return colSnap(viewCol(ref.path), true); throw e; }
}

const listeners = new Set();
export function onSnapshot(ref, a, b, c) {
  start();
  const [next, error] = typeof a === 'function' ? [a, b] : [b, c];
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
async function refresh(l) {
  try {
    await (l.ref.type === 'doc' ? fetchDoc(l.ref.path) : fetchCol(l.ref.path));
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
    clearTimeout(due.get(l)); due.set(l, setTimeout(() => { due.delete(l); refresh(l); }, 60));
  }
}
function showLocal(path) {
  for (const l of listeners) if (l.ref.path === path || l.ref.path === parentOf(path)) emit(l, !l.fromServer);
}
function refreshAll() { for (const l of listeners) refresh(l); }

// ---------- writes ----------
let outbox = [];
const waiting = new Map();   // write id -> {resolve, reject}
let flushing = false;

function write(path, op, data) {
  start();
  const o = { n: autoId(), path, op, data: data === undefined ? undefined : clone(data) };
  if (op === 'update' && !viewDoc(path).data) return Promise.reject(err('not-found'));
  outbox.push(o); ls.set(OUTBOX(), outbox);
  showLocal(path);
  const p = new Promise((resolve, reject) => waiting.set(o.n, { resolve, reject }));
  flush();
  return p;
}
export const setDoc = (ref, data, opts) => write(ref.path, opts && opts.merge ? 'merge' : 'set', data);
export const updateDoc = (ref, data) => write(ref.path, 'update', data);
export const deleteDoc = ref => write(ref.path, 'delete');

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (outbox.length) {
      const o = outbox[0];
      let failure = null;
      try { await api('write', { path: o.path, op: o.op, data: o.data }); }
      catch (e) { if (e.code === 'unavailable' || e.code === 'unauthenticated') break; failure = e; }
      // sent (or refused): it's no longer ours to show; the server's copy is
      outbox.shift(); ls.set(OUTBOX(), outbox);
      try {
        if (!failure) {
          const c = docCache(o.path);
          const next = applyOp(c ? c.data : null, o);
          saveServerDoc(o.path, next);
          const col = colCache(parentOf(o.path));
          if (col) { const rest = col.filter(d => d.id !== idOf(o.path)); if (next != null) rest.push({ id: idOf(o.path), data: next }); ls.set(ckey(parentOf(o.path)), rest); }
        }
      } catch (e) {}
      const w = waiting.get(o.n); waiting.delete(o.n);
      if (failure) { if (w) w.reject(failure); changed(o.path); }   // refused: show the real data again
      else { if (w) w.resolve(); showLocal(o.path); }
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
  if (started || !getAuth().currentUser) return; started = true;
  outbox = ls.get(OUTBOX()) || [];
  addEventListener('online', () => { flush(); refreshAll(); ensureHub(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { flush(); refreshAll(); ensureHub(); } });
  setInterval(() => { if (outbox.length) flush(); }, 15000);
  ensureHub();
  flush();
}

// test hook (tests/store.test.js)
export const _internal = { applyOp, viewCol, viewDoc };
