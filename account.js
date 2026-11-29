// Sign-in against the app's own server (accounts live in Azure SQL).
// Same functions and error codes the app used with Firebase Auth, so app.js barely changed.
const TOKEN = 'sl.token', USER = 'sl.user';
const auth = { currentUser: null };
const listeners = new Set();
let settled = false;

const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };

export const token = () => get(TOKEN);

function toUser(u) {
  return { uid: u.uid, email: u.email, displayName: u.displayName || '', isAnonymous: false,
           metadata: { creationTime: new Date(u.createdAt || Date.now()).toUTCString() } };
}
function setUser(u, tok) {
  if (tok !== undefined) put(TOKEN, tok);
  put(USER, u ? JSON.stringify(u) : null);
  auth.currentUser = u ? toUser(u) : null;
  settled = true;
  for (const cb of listeners) try { cb(auth.currentUser); } catch (e) { console.error(e); }
}

export async function call(path, body) {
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

/** Called by store.js when the server no longer accepts our session. */
export function sessionEnded() { if (auth.currentUser) { setUser(null, null); location.reload(); } }

export function getAuth() { return auth; }

export function onAuthStateChanged(_auth, cb) {
  listeners.add(cb);
  if (settled) cb(auth.currentUser);
  return () => listeners.delete(cb);
}

// on load: trust the saved account at once (so the app opens offline), then check it with the server
(function start() {
  const saved = get(USER), tok = token();
  if (!tok || !saved) { setTimeout(() => setUser(null, null)); return; }
  let u; try { u = JSON.parse(saved); } catch (e) { setTimeout(() => setUser(null, null)); return; }
  setTimeout(() => setUser(u));
  call('me').then(fresh => { put(USER, JSON.stringify(fresh)); if (auth.currentUser) Object.assign(auth.currentUser, toUser(fresh)); })
    .catch(e => { if (e.status === 401) sessionEnded(); });
})();

export async function createUserWithEmailAndPassword(_auth, email, password) {
  const r = await call('register', { email, password, name: window._pendingName || '' });
  setUser(r.user, r.token);
  return { user: auth.currentUser };
}

export async function signInWithEmailAndPassword(_auth, email, password) {
  const r = await call('signin', { email, password });
  setUser(r.user, r.token);
  return { user: auth.currentUser };
}

export async function updateProfile(user, { displayName }) {
  const u = await call('profile', { displayName });
  put(USER, JSON.stringify(u));
  user.displayName = u.displayName;
}

export async function sendPasswordResetEmail(_auth, email) {
  try { await call('reset', { email }); }
  catch (e) { if (e.code === 'auth/operation-not-allowed') e.code = 'auth/reset-unavailable'; throw e; }
}

/** Finishes a reset from the emailed link (?reset=code). */
export async function confirmPasswordReset(_auth, code, password) { await call('reset/confirm', { code, password }); }

export async function signOut() {
  try { await call('signout', {}); } catch (e) {}
  // forget the lists this phone kept for offline use (unsent changes stay, for the next sign-in)
  const uid = auth.currentUser && auth.currentUser.uid;
  try { for (const k of Object.keys(localStorage)) if (uid && k.startsWith('sl.c:' + uid + ':')) localStorage.removeItem(k); } catch (e) {}
  setUser(null, null);
}
