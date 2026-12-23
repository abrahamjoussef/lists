// Sign-in against the app's own server (accounts live in Firebase's Firestore).
import { track } from './loading-feedback.js?v=156';
const TOKEN = 'sl.token', USER = 'sl.user';
const state = { user: null };
const listeners = new Set();
let settled = false;

const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };

export const token = () => get(TOKEN);

function toUser(u) {
  return { uid: u.uid, email: u.email, displayName: u.displayName || '', admin: !!u.admin,
           metadata: { creationTime: new Date(u.createdAt || Date.now()).toUTCString() } };
}
function setUser(u, tok) {
  if (tok !== undefined) put(TOKEN, tok);
  put(USER, u ? JSON.stringify(u) : null);
  state.user = u ? toUser(u) : null;
  settled = true;
  for (const cb of listeners) try { cb(state.user); } catch (e) { console.error(e); }
}

export function call(path, body) { return track(send(path, body), body === undefined ? 'load' : 'save'); }
async function send(path, body) {
  let res;
  try {
    res = await fetch('api/auth/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: 'Bearer ' + token() } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) { throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.code || res.status), { code: data.code || (res.status === 401 ? 'auth/unauthenticated' : 'auth/internal-error'), status: res.status });
  return data;
}

/** Called by data-store.js when the server no longer accepts our session. */
export function sessionEnded() { if (state.user) { setUser(null, null); location.reload(); } }

/** The signed-in account ({uid, email, displayName, metadata}), or null. */
export const currentUser = () => state.user;

/** Calls cb(user or null) once the account is known, and on every sign-in and sign-out. */
export function onUserChanged(cb) {
  listeners.add(cb);
  if (settled) cb(state.user);
  return () => listeners.delete(cb);
}

// on load: trust the saved account at once (so the app opens offline), then check it with the server
(function start() {
  const saved = get(USER), tok = token();
  if (!tok || !saved) { setTimeout(() => setUser(null, null)); return; }
  let u; try { u = JSON.parse(saved); } catch (e) { setTimeout(() => setUser(null, null)); return; }
  setTimeout(() => setUser(u));
  // checked in the background (no loading pill): the app is already open with what this phone kept
  send('me').then(fresh => { put(USER, JSON.stringify(fresh)); if (state.user) Object.assign(state.user, toUser(fresh)); })
    .catch(e => { if (e.status === 401) sessionEnded(); });
})();

/** The version of the terms (terms/index.html) shown at sign-up; the server's Terms.Version must match. */
export const TERMS_VERSION = '2026-11-30';

/** Makes an account; only after the person ticked "I agree" to the terms of version TERMS_VERSION. */
export async function register(email, password) {
  const r = await call('register', { email, password, name: window._pendingName || '', termsVersion: TERMS_VERSION });
  setUser(r.user, r.token);
  return { user: state.user };
}

export async function signIn(email, password) {
  const r = await call('signin', { email, password });
  setUser(r.user, r.token);
  return { user: state.user };
}

export async function requestPasswordReset(email, lang) {
  try { await call('reset', { email, lang }); }
  catch (e) { if (e.code === 'auth/operation-not-allowed') e.code = 'auth/reset-unavailable'; throw e; }
}

/** Tells someone by email what you share with them; the app sends it (POST api/share-email). */
export const sendShareEmail = (email, lang) => call('../share-email', { email, lang });

/** Whether the emailed link (?reset=code) still works; answers {email} or throws auth/invalid-action-code. */
export const checkPasswordReset = code => call('reset/check', { code });

/** Saves the new password from the emailed link and signs in with it. False: saved, but this account can't sign in now. */
export async function finishPasswordReset(code, password) {
  const r = await call('reset/confirm', { code, password });
  if (state.user && (!r.user || state.user.uid !== r.user.uid)) await signOut();   // someone else was signed in here
  if (r.token) setUser(r.user, r.token);
  return !!r.token;
}

/** Changes the password from inside the app. This device stays signed in; the others are signed out. */
export const changePassword = (current, password) => call('password', { current, password });

export async function signOut() {
  try { await call('signout', {}); } catch (e) {}
  // forget the lists this phone kept for offline use (unsent changes stay, for the next sign-in)
  const uid = state.user && state.user.uid;
  try { for (const k of Object.keys(localStorage)) if (uid && k.startsWith('sl.c:' + uid + ':')) localStorage.removeItem(k); } catch (e) {}
  setUser(null, null);
}
