// In-app help: a small help centre. Ask a question at the top, tap a popular question, or browse the
// topics by area; answers come from the server's built-in English and Arabic topics
// (server/Help/HelpTopics.cs). No AI. Nothing is saved: the conversation lives only while the page is open.
import { askHelp, helpTopics } from "./data-store.js?v=186";
import { SCALE, SCALE_SVG } from "./list-types.js?v=186";
import { t, lang } from "./translations.js?v=186";
import { buttonWork, busyLook } from "./loading-feedback.js?v=186";

const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }

const MAX = 500;
const fwd = () => document.documentElement.dir === 'rtl' ? '‹' : '›';   // "go" arrow at the end of a row
// view: 'home' (ask box, popular questions, topics) or 'chat' (the conversation)
let chat = null;   // { view, turns:[{role, text, related, error}], busy, draft, open:Set(area), topics:{lang, list} }
// popular questions: topic ids in server/Help/HelpTopics.cs
const STARTERS = [['share','helpQ1'], ['tick','helpQ2'], ['versions','helpQ3'], ['install','helpQ4']];
// the topics grouped by area; a topic the server adds later lands in the last area
const AREAS = [
  ['start',  '🚀', ['start','my-space','my-space-view','pin','new-list','add-item','edit-item','templates','rename-delete','archive']],
  ['lists',  '✅', ['tick','history','units','assign','recipe','photos','attachments','search','live']],
  ['dates',  '📅', ['due','reminders','repeat']],
  ['notes',  '📓', ['notebook','format','versions']],
  ['budget', '💰', ['budget','budget-pace','budget-extras','budget-leave-out','budget-month']],
  ['split',  '🤝', ['split','split-between','split-payment','split-paid','split-settle']],
  ['weight', 'scale', ['weight','weight-goal']],
  ['collect','💵', ['collect','collect-paid']],
  ['circle', '🪙', ['circle','circle-start','circle-round','circle-turns','circle-leave']],
  ['contacts','📇', ['contacts','contacts-card','contacts-use']],
  ['share',  '👥', ['share','access','their-lists']],
  ['notif',  '🔔', ['notifications','push']],
  ['app',    '⚙️', ['install','language','theme','account','free','slow']],
];

export function openHelp(){
  if (!chat) chat = { view:'home', turns: [], busy: false, draft: '', open: new Set(), topics: null };
  render(); loadTopics();
  setTimeout(() => { const i=$('helpInput'); if (i && matchMedia('(min-width:600px)').matches) i.focus(); }, 50);
}
export function closeHelp(){ const s=$('helpSheet'); if (s) s.remove(); const b=$('helpBtn'); if (b) b.focus(); }
export function helpOpen(){ return !!$('helpSheet'); }
document.addEventListener('keydown', e => { if (e.key==='Escape' && helpOpen()) closeHelp(); });

async function loadTopics(){
  const C = chat;
  if (C.topics && C.topics.lang === lang) return;
  try{ const r = await helpTopics(lang); C.topics = { lang, list: r.topics || [] }; }
  catch(e){ return; }
  if (helpOpen() && C.view === 'home') render();
}

function render(){
  const C = chat;
  let wrap = $('helpSheet');
  // keep the reader's place: re-drawing the same view must not move the scroll position
  const prev = $('helpLog'), keep = prev && prev.dataset.view === C.view ? prev.scrollTop : null;
  if (wrap){ const i=$('helpInput'); if (i) C.draft = i.value; }
  else { wrap = el('div','sheet help-sheet'); wrap.id='helpSheet'; wrap.onclick = e => { if (e.target===wrap) closeHelp(); }; document.body.appendChild(wrap); }
  wrap.innerHTML = '';
  const box = el('div','box help-box'); box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','helpTitle');

  // top row: back to topics (in a conversation), title, close
  const top = el('div','sheet-top help-top');
  if (C.view === 'chat'){
    const back = el('button','help-back', t('helpBack')); back.type='button'; back.id='helpBack';
    back.onclick = () => { C.view='home'; render(); const l=$('helpLog'); if (l) l.scrollTop = 0; };
    top.appendChild(back);
  }
  const h = el('h3',null,t('helpTitle')); h.id='helpTitle'; top.appendChild(h);
  const x = el('button','sheet-x','✕'); x.type='button'; x.setAttribute('aria-label',t('close')); x.onclick=closeHelp;
  top.appendChild(x); box.appendChild(top);

  if (C.view === 'home') renderHome(box); else renderChat(box);
  wrap.appendChild(box);
  const log = $('helpLog'); if (!log) return;
  log.dataset.view = C.view;
  if (C.view === 'home'){ if (keep != null) log.scrollTop = keep; return; }
  // a new question: show it at the top with its answer under it, rather than jumping to the bottom
  if (C.jump){ const me = log.querySelectorAll('.help-msg.me'); const last = me[me.length-1];
    if (last) log.scrollTop = last.offsetTop - log.offsetTop - 8; }
  else if (keep != null) log.scrollTop = keep;
}

function askForm(){
  const C = chat;
  const form = el('form','help-form'); form.autocomplete='off';
  const inp = document.createElement('input'); inp.id='helpInput'; inp.type='search'; inp.maxLength=MAX; inp.value=C.draft;
  inp.placeholder=t('helpPh'); inp.setAttribute('aria-label',t('helpPh')); inp.enterKeyHint='send';
  const go = el('button','btn btn-primary help-go'); go.type='submit'; go.id='helpSend';
  go.setAttribute('aria-label', t('helpSend'));
  go.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (C.busy) busyLook(go, t('helpSending'));
  form.onsubmit = e => { e.preventDefault(); send(inp.value); };
  form.append(inp, go);
  return form;
}

function renderHome(box){
  const C = chat;
  const body = el('div','help-body'); body.id='helpLog';
  // greeting and the ask box
  const hero = el('div','help-hero');
  const logo = document.createElement('img'); logo.className='help-logo'; logo.alt=''; logo.width=44; logo.height=44; logo.setAttribute('data-theme-icon','');
  logo.src='icons/theme-'+((window.TickwiseThemes && window.TickwiseThemes.current()) || 'ocean')+'.svg?v=186';
  const ht = el('div','help-hero-t'); ht.append(el('b',null,t('helpHow')), el('small',null,t('helpHello')));
  const hrow = el('div','help-hero-row'); hrow.append(logo, ht);
  hero.append(hrow, askForm());
  body.appendChild(hero);

  // popular questions
  body.appendChild(el('div','help-h',t('helpPopular')));
  const pop = el('div','help-pop');
  for (const [id, k] of STARTERS){
    const b = el('button','help-pop-b'); b.type='button'; b.dataset.topic=id;
    b.append(el('span',null,t(k)), el('i','help-chev',fwd()));
    b.onclick = () => send(t(k), id);
    pop.appendChild(b);
  }
  body.appendChild(pop);

  // browse by area
  body.appendChild(el('div','help-h',t('helpBrowse')));
  const list = (C.topics && C.topics.lang === lang) ? C.topics.list : null;
  const areas = el('div','help-areas');
  if (!list) areas.appendChild(el('div','help-loading',t('loading')));
  else {
    const known = new Set(AREAS.flatMap(a => a[2]));
    for (const [key, icon, ids] of AREAS){
      const qs = ids.map(id => list.find(x => x.id === id)).filter(Boolean);
      if (key === 'app') for (const x of list) if (!known.has(x.id)) qs.push(x);
      if (!qs.length) continue;
      const open = C.open.has(key);
      const card = el('div','help-area'+(open?' open':''));
      const head = el('button','help-area-h'); head.type='button'; head.dataset.area=key; head.setAttribute('aria-expanded', open?'true':'false');
      const ic = el('span','help-area-ic'); if (icon===SCALE) ic.innerHTML=SCALE_SVG; else ic.textContent=icon; ic.setAttribute('aria-hidden','true');
      const tt = el('span','help-area-t'); tt.append(el('b',null,t('helpArea_'+key)), el('small',null,t(qs.length===1 ? 'helpCount1' : qs.length===2 ? 'helpCount2' : 'helpCount',{n:qs.length})));
      head.append(ic, tt, el('i','help-chev', open ? '⌃' : '⌄'));
      head.onclick = () => { const opening = !C.open.has(key); if (opening) C.open.add(key); else C.open.delete(key); render();
        if (opening){ const c = document.querySelector('.help-area-h[data-area="'+key+'"]'); if (c) c.parentElement.scrollIntoView({ block:'nearest' }); } };
      card.appendChild(head);
      if (open){
        const ul = el('div','help-qs');
        for (const q of qs){
          const b = el('button','help-q'); b.type='button'; b.dataset.topic=q.id;
          b.append(el('span',null,q.question), el('i','help-chev',fwd()));
          b.onclick = () => send(q.question, q.id);
          ul.appendChild(b);
        }
        card.appendChild(ul);
      }
      areas.appendChild(card);
    }
  }
  body.appendChild(areas);
  body.appendChild(el('div','help-foot',t('helpScope')));
  box.appendChild(body);
}

function renderChat(box){
  const C = chat;
  const log = el('div','help-log'); log.id='helpLog'; log.setAttribute('aria-live','polite');
  C.turns.forEach((m, i) => {
    log.appendChild(bubble(m.role, m.text, m.error));
    // follow-up questions under the latest answer
    if (i === C.turns.length-1 && !C.busy && m.related && m.related.length){
      const sug = el('div','help-sug');
      sug.appendChild(el('div','help-sug-h',t('helpMore')));
      for (const r of m.related){ const b=el('button','help-q',null); b.type='button'; b.append(el('span',null,r.question), el('i','help-chev',fwd())); b.onclick=()=>send(r.question, r.id); sug.appendChild(b); }
      log.appendChild(sug);
    }
  });
  if (C.busy){ const d=bubble('bot',''); d.classList.add('typing'); d.setAttribute('aria-label',t('helpThinking')); d.innerHTML='<i></i><i></i><i></i>'; log.appendChild(d); }
  box.appendChild(log);
  const dock = el('div','help-dock'); dock.append(askForm(), el('div','help-foot',t('helpScope')));
  box.appendChild(dock);
}

function bubble(role, text, error){
  return el('div','help-msg '+(role==='me'?'me':'bot')+(error?' err':''), text);
}

async function send(text, topic){
  const C = chat;
  text = (text||'').trim().slice(0, MAX);
  if (!text || C.busy) return;
  C.view = 'chat';
  C.turns.push({ role:'me', text }); C.draft=''; C.busy=true; C.jump=true;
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
  C.busy=false; C.jump=true;
  if (helpOpen()) { render(); C.jump=false; const j=$('helpInput'); if (j && matchMedia('(min-width:600px)').matches) j.focus(); }
}
