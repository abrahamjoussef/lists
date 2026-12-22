// The page the "Forgot password" email opens: new-password/?reset=code. It only sets the new password; signing in
// happens in the app afterwards (?signin opens its sign-in form).
import { t, isAr, setLang, applyStatic } from './translations.js?v=154';
import { finishPasswordReset, currentUser, signOut } from './account.js?v=154';
import { busyButton } from './loading-feedback.js?v=154';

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

function clearError() {
  $('npErr').className = 'auth-alert hidden'; $('npErr').textContent = '';
  for (const i of [pass, again]) { i.classList.remove('bad'); i.removeAttribute('aria-invalid'); }
}
function showError(msg, field) {
  clearError();
  const icon = document.createElement('span'), words = document.createElement('span');
  icon.className = 'ic'; icon.setAttribute('aria-hidden', 'true');
  words.className = 'msg'; words.textContent = msg;
  $('npErr').append(icon, words); $('npErr').className = 'auth-alert err pop';
  if (field) { field.classList.add('bad'); field.setAttribute('aria-invalid', 'true'); field.focus(); }
}
function typed() {
  clearError();
  $('npLen').classList.toggle('ok', pass.value.length >= 6);
  $('npSame').classList.toggle('ok', !!pass.value && pass.value === again.value);
}
pass.addEventListener('input', typed); again.addEventListener('input', typed);

function end(title, words) {
  forget(); pass.value = again.value = '';
  $('npEndTitle').textContent = $('npTop').textContent = document.title = t(title); $('npEndText').textContent = t(words);
  $('npForm').classList.add('hidden'); $('npEnd').classList.remove('hidden'); $('npEnd').focus();
}
if (!code) end('newPassOldTitle', 'newPassOld');

$('npForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!pass.value) return showError(t('newPassNeeded'), pass);
  if (pass.value.length < 6) return showError(t('errWeak'), pass);
  if (pass.value !== again.value) return showError(t(again.value ? 'passMismatch' : 'confirmPassNeeded'), again);
  const idle = busyButton($('npSave'), t('savingBtn'));
  try {
    await finishPasswordReset(code, pass.value);
  } catch (err) {
    idle();
    const c = (err && err.code) || '';
    if (c.includes('invalid-action-code')) return end('newPassOldTitle', 'newPassOld');
    return showError(t(c.includes('weak-password') ? 'errWeak' : c.includes('too-many-requests') ? 'errMany' : c.includes('network') ? 'errNet' : 'errGeneric'), c.includes('weak-password') ? pass : null);
  }
  if (currentUser()) await signOut();   // the new password signed this account out everywhere, here too
  idle();
  end('newPassSavedTitle', 'newPassDone');
});
