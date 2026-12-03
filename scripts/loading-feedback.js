// Loading feedback, shared by the app and the admin page.
// The app runs on Azure's free plan, which puts the server to sleep when nobody has used it for a while;
// the first request after that can take 20–30 seconds. So nothing should ever just sit there silently:
//  - every request to the server goes through track(). When one takes more than a moment, a small pill at
//    the top says "Saving…" or "Loading…"; after a few seconds it adds that the server is waking up;
//  - busyButton(button, 'Signing in…') puts a spinner and a label inside the button that started the action.
//    While a button says what's happening, the pill stays away until the wait gets long.
const SHOW_AFTER = 700, SLOW_AFTER = 4500;
// until the page calls setBusyText: the page's own texts (put in by the server, see server/Texts/PageTexts.cs)
const PAGE_TEXT = (() => { try { return JSON.parse(document.getElementById('texts').textContent); } catch (e) { return null; } })();
const KEYS = { save: 'busySave', load: 'busyLoad', work: 'busyWork', slow: 'busySlow' };
const DEFAULT_TEXT = k => { const l = document.documentElement.lang === 'ar' ? 'ar' : 'en'; return PAGE_TEXT?.[l]?.[KEYS[k]] ?? PAGE_TEXT?.en?.[KEYS[k]] ?? ''; };
const pending = new Map();   // id -> {kind: 'save'|'load', at}
let seq = 0, buttons = 0, ticker = null, pill = null, shown = '';
let text = DEFAULT_TEXT;

/** Sets the words the pill uses: fn('save'|'load'|'work'|'slow') -> text. */
export function setBusyText(fn) { text = fn; shown = ''; update(); }

/** Shows loading feedback while `promise` runs. kind: 'save' for changes, 'load' for reads. Returns the promise. */
export function track(promise, kind = 'load') {
  const id = ++seq;
  pending.set(id, { kind, at: Date.now() });
  if (!ticker) ticker = setInterval(update, 250);
  const done = () => { pending.delete(id); update(); };
  promise.then(done, done);
  return promise;
}

/** Counts `promise` as work a button is already showing (see busyButton); returns the promise. */
export function buttonWork(promise) {
  buttons++;
  const done = () => { buttons--; update(); };
  promise.then(done, done);
  return promise;
}

/** Makes a button look busy: disabled, a spinner and a label such as "Saving…". For buttons drawn again on every render. */
export function busyLook(btn, label) {
  btn.disabled = true;
  btn.classList.add('is-busy');
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = '';
  const s = document.createElement('span'); s.className = 'spin'; s.setAttribute('aria-hidden', 'true');
  const l = document.createElement('span'); l.className = 'busy-label'; l.textContent = label;
  btn.append(s, l);
}

/** Puts a button into its busy look until the returned function is called, which brings it back as it was. */
export function busyButton(btn, label) {
  if (!btn || btn.classList.contains('is-busy')) return () => {};
  const before = [...btn.childNodes], disabled = btn.disabled;
  busyLook(btn, label);
  buttons++; update();
  let ended = false;
  return () => {
    if (ended) return; ended = true;
    buttons--;
    btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy');
    btn.replaceChildren(...before); btn.disabled = disabled;
    update();
  };
}

/** True while any request is on its way (used by tests and by the app's own loading states). */
export const busy = () => pending.size > 0;

function update() {
  if (!pending.size) {
    clearInterval(ticker); ticker = null;
    hide();
    return;
  }
  let oldest = Infinity, saving = false;
  for (const p of pending.values()) { oldest = Math.min(oldest, p.at); if (p.kind === 'save') saving = true; }
  const age = Date.now() - oldest;
  const slow = age >= SLOW_AFTER;
  if (!slow && (age < SHOW_AFTER || buttons > 0)) return hide();
  const head = slow && buttons > 0 ? text('work') : text(saving ? 'save' : 'load');
  show(head, slow ? text('slow') : '');
}

function show(head, sub) {
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'busy-pill'; pill.id = 'busyPill';
    pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite');
    const s = document.createElement('span'); s.className = 'spin'; s.setAttribute('aria-hidden', 'true');
    const box = document.createElement('span'); box.className = 'bp-text';
    box.append(document.createElement('b'), document.createElement('small'));
    pill.append(s, box);
    document.body.appendChild(pill);
  }
  const key = head + '\n' + sub;
  if (key !== shown) {
    shown = key;
    pill.querySelector('b').textContent = head;
    const small = pill.querySelector('small');
    small.textContent = sub; small.hidden = !sub;
    pill.classList.toggle('slow', !!sub);
  }
  pill.classList.add('show');
}
function hide() { if (pill) pill.classList.remove('show'); }
