// The page the "Forgot password" email opens: new-password/?reset=code. It says at once when the link no
// longer works and offers a new one; saving the new password also signs in, so the app opens straight away.
import { t, isAr, lang, setLang, applyStatic } from './translations.js?v=155';
import { checkPasswordReset, finishPasswordReset, requestPasswordReset, onUserChanged } from './account.js?v=155';
import { busyButton } from './loading-feedback.js?v=155';

const $ = id => document.getElementById(id);
const pass = $('npPass'), again = $('npPass2');

applyStatic();
document.title = t('newPassTitle');

// the code stays in this tab only, not in the address bar or the browser's history (sessionStorage: a reload, or switching the language, keeps it)
const KEY = 'resetCode';
let code = new URLSearchParams(location.search).get('reset') || '';
try { if (code) sessionStorage.setItem(KEY, code); else code = sessionStorage.getItem(KEY) || ''; } catch (e) {}
if (location.search) history.replaceState(null, '', location.pathname);
const forget = () => { code = ''; try { sessionStorage.removeItem(KEY); } catch (e) {} };

$('npLang').onclick = () => setLang(isAr ? 'en' : 'ar');

for (const b of document.querySelectorAll('.np-eye')) b.onclick = () => {
  const show = pass.type === 'password';
  pass.type = again.type = show ? 'text' : 'password';
  for (const x of document.querySelectorAll('.np-eye')) x.setAttribute('aria-pressed', String(show));
};

function clearError(box = $('npErr')) {
  box.className = 'auth-alert hidden'; box.textContent = '';
  for (const i of [pass, again, $('npMail')]) { i.classList.remove('bad'); i.removeAttribute('aria-invalid'); }
}
function showError(msg, field, box = $('npErr')) {
  clearError(box);
  const icon = document.createElement('span'), words = document.createElement('span');
  icon.className = 'ic'; icon.setAttribute('aria-hidden', 'true');
  words.className = 'msg'; words.textContent = msg;
  box.append(icon, words); box.className = 'auth-alert err pop';
  if (field) { field.classList.add('bad'); field.setAttribute('aria-invalid', 'true'); field.focus(); }
}
function typed() {
  clearError();
  $('npLen').classList.toggle('ok', pass.value.length >= 6);
  $('npSame').classList.toggle('ok', !!pass.value && pass.value === again.value);
}
pass.addEventListener('input', typed); again.addEventListener('input', typed);

const show = id => { for (const x of ['npForm', 'npEnd']) $(x).classList.toggle('hidden', x !== id); };
/** The last screen: `next` is what it offers, 'app' or 'signin' (a button) or 'again' (ask for a new link). */
function end(title, words, next) {
  forget(); pass.value = again.value = '';
  $('npEndTitle').textContent = $('npTop').textContent = document.title = t(title); $('npEndText').textContent = words;
  $('npAgain').classList.toggle('hidden', next !== 'again');
  $('npEndGo').classList.toggle('hidden', next === 'again');
  $('npEndGo').href = next === 'app' ? './' : './?signin'; $('npEndGo').textContent = t(next === 'app' ? 'mailBtn' : 'signIn');
  show('npEnd'); $('npEnd').focus();
}
const linkOver = () => end('newPassOldTitle', t('newPassOld'), 'again');
const trouble = c => t(c.includes('too-many') ? 'errMany' : c.includes('network') ? 'errNet' : 'errGeneric');
const codeOf = err => (err && err.code) || '';

// is the link still good? Asked before anything is typed. When that can't be found out now, saving will tell.
(async () => {
  if (!code) return linkOver();
  try {
    const { email } = await checkPasswordReset(code);
    $('npHint').textContent = t('newPassFor', { email }); $('npUser').value = email;
  } catch (err) { if (codeOf(err).includes('invalid-action-code')) return linkOver(); }
  show('npForm');
})();

$('npForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!pass.value) return showError(t('newPassNeeded'), pass);
  if (pass.value.length < 6) return showError(t('errWeak'), pass);
  if (pass.value !== again.value) return showError(t(again.value ? 'passMismatch' : 'confirmPassNeeded'), again);
  const idle = busyButton($('npSave'), t('savingBtn'));
  let signedIn;
  try {
    signedIn = await finishPasswordReset(code, pass.value);
  } catch (err) {
    idle();
    const c = codeOf(err);
    if (c.includes('invalid-action-code')) return linkOver();
    return c.includes('weak-password') ? showError(t('errWeak'), pass) : showError(trouble(c));
  }
  idle();
  end('newPassSavedTitle', t(signedIn ? 'newPassIn' : 'newPassDone'), signedIn ? 'app' : 'signin');
});

// a new link, from the "no longer works" screen
onUserChanged(u => { if (u && !$('npMail').value) $('npMail').value = u.email; });
$('npMail').addEventListener('input', () => clearError($('npMailErr')));
$('npAgain').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('npMail').value.trim(), box = $('npMailErr');
  if (!/^\S+@\S+\.\S+$/.test(email)) return showError(t('errEmail'), $('npMail'), box);
  const idle = busyButton($('npSend'), t('sendingReset'));
  try { await requestPasswordReset(email, lang); }
  catch (err) { idle(); return showError(codeOf(err) === 'auth/reset-unavailable' ? t('resetUnavailable') : trouble(codeOf(err)), null, box); }
  idle();
  end('newPassSentTitle', t('newPassSent', { email }), 'signin');
});
