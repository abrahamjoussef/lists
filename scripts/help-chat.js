// In-app help chat: questions about using Shared Lists, answered by the server from built-in English and
// Arabic topics (server/Help/HelpTopics.cs). No AI.
// The conversation lives only in this page while it is open; nothing is saved.
import { askHelp } from "./data-store.js?v=64";
import { t, lang } from "./translations.js?v=64";
import { buttonWork, busyLook } from "./loading-feedback.js?v=64";

const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }

const MAX = 500;
let chat = null;   // { turns:[{role:'me'|'bot', text, related, error}], busy, draft }
// starter questions: topic ids in server/Help/HelpTopics.cs
const STARTERS = [['share','helpQ1'], ['tick','helpQ2'], ['versions','helpQ3'], ['install','helpQ4']];

export function openHelp(){
  if (!chat) chat = { turns: [], busy: false, draft: '' };
  render();
  setTimeout(() => { const i=$('helpInput'); if (i) i.focus(); }, 50);
}
export function closeHelp(){ const s=$('helpSheet'); if (s) s.remove(); const b=$('helpBtn'); if (b) b.focus(); }
export function helpOpen(){ return !!$('helpSheet'); }
document.addEventListener('keydown', e => { if (e.key==='Escape' && helpOpen()) closeHelp(); });

function render(){
  const C = chat;
  let wrap = $('helpSheet');
  if (wrap){ const i=$('helpInput'); if (i) C.draft = i.value; }
  else { wrap = el('div','sheet help-sheet'); wrap.id='helpSheet'; wrap.onclick = e => { if (e.target===wrap) closeHelp(); }; document.body.appendChild(wrap); }
  wrap.innerHTML = '';
  const box = el('div','box help-box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','helpTitle');

  const head = el('div','help-head');
  const h = el('h3',null,t('helpTitle')); h.id='helpTitle';
  const x = el('button','sb-x','✕'); x.type='button'; x.setAttribute('aria-label',t('close')); x.onclick=closeHelp;
  head.append(h, x); box.appendChild(head);

  const log = el('div','help-log'); log.id='helpLog'; log.setAttribute('aria-live','polite');
  log.appendChild(bubble('bot', t('helpHello')));
  if (!C.turns.length){
    const sug = el('div','help-sug');
    for (const [id, k] of STARTERS) sug.appendChild(sugBtn(t(k), id));
    log.appendChild(sug);
  }
  C.turns.forEach((m, i) => {
    log.appendChild(bubble(m.role, m.text, m.error));
    // follow-up questions under the latest answer
    if (i === C.turns.length-1 && !C.busy && m.related && m.related.length){
      const sug = el('div','help-sug');
      for (const r of m.related) sug.appendChild(sugBtn(r.question, r.id));
      log.appendChild(sug);
    }
  });
  if (C.busy){ const d=bubble('bot',''); d.classList.add('typing'); d.setAttribute('aria-label',t('helpThinking')); d.innerHTML='<i></i><i></i><i></i>'; log.appendChild(d); }
  box.appendChild(log);

  const form = el('form','help-form'); form.autocomplete='off';
  const inp = document.createElement('input'); inp.id='helpInput'; inp.maxLength=MAX; inp.value=C.draft;
  inp.placeholder=t('helpPh'); inp.setAttribute('aria-label',t('helpPh')); inp.enterKeyHint='send';
  const go = el('button','btn btn-primary',t('helpSend')); go.type='submit'; go.id='helpSend';
  if (C.busy) busyLook(go, t('helpSending'));
  form.onsubmit = e => { e.preventDefault(); send(inp.value); };
  form.append(inp, go); box.appendChild(form);
  box.appendChild(el('div','help-foot',t('helpScope')));

  wrap.appendChild(box);
  log.scrollTop = log.scrollHeight;
}

function sugBtn(text, topic){
  const b = el('button','chip',text); b.type='button'; b.onclick=()=>send(text, topic); return b;
}

function bubble(role, text, error){
  const b = el('div','help-msg '+(role==='me'?'me':'bot')+(error?' err':''), text);
  return b;
}

async function send(text, topic){
  const C = chat;
  text = (text||'').trim().slice(0, MAX);
  if (!text || C.busy) return;
  C.turns.push({ role:'me', text }); C.draft=''; C.busy=true;
  const i=$('helpInput'); if (i) i.value='';
  render();
  try{
    // the "typing" dots and the busy Send button show it's working; the top pill only joins in if it gets slow
    const r = await buttonWork(askHelp(topic ? null : text, lang, topic || null));
    C.turns.push({ role:'bot', text:r.answer, related:r.related || [] });
  }catch(e){
    const code = e && e.code;
    C.turns.push({ role:'bot', error:true, text: t(code==='too-many-requests' ? 'helpTooMany' : code==='unavailable' ? 'errNet' : 'errGeneric') });
  }
  C.busy=false;
  if (helpOpen()) { render(); const j=$('helpInput'); if (j) j.focus(); }
}
