// Rich text in notes (v119): bold, italic, underline, strikethrough, title and heading, text size, colour,
// highlight, bulleted and numbered lists, checklists and indenting.
// A note keeps its words as plain text in `body` (search, previews, notifications and the line-by-line changes in
// History use it) and its formatting in `html`. Notes written before v119 have no `html`: their text is shown
// as it was and becomes formatted text the first time someone changes it.
// Only a small set of tags and classes is kept, here and again on the server (server/Actions/NoteHtml.cs), so a
// note can never carry scripts, links, pictures or styles from somewhere else, even when text is pasted in.

export const COLORS = ['red', 'orange', 'green', 'blue', 'purple', 'grey'];   // text colour: span.c-*
export const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink'];                // highlight: span.h-*
export const SIZES = ['s', 'n', 'l', 'xl'];                                    // text size: span.fs-* (n = normal)
export const HTML_MAX = 60000;

const KIND = { c: [...COLORS, 'def'], h: [...HIGHLIGHTS, 'none'], fs: SIZES };
const SPAN_CLASS = new RegExp('^(?:' + Object.entries(KIND).map(([k, v]) => k + '-(?:' + v.join('|') + ')').join('|') + ')$');
// tag in -> tag out; anything not here is unwrapped (its text kept), and DROP is left out with all it holds
const TAGS = { B:'b', STRONG:'b', I:'i', EM:'i', U:'u', INS:'u', S:'s', STRIKE:'s', DEL:'s', SPAN:'span', FONT:'span', BR:'br',
  DIV:'div', P:'div', H1:'h2', H2:'h2', H3:'h3', H4:'h3', H5:'h3', H6:'h3', UL:'ul', OL:'ol', LI:'li',
  SECTION:'div', ARTICLE:'div', HEADER:'div', FOOTER:'div', BLOCKQUOTE:'div', PRE:'div', TR:'div', DT:'div', DD:'div', FIGURE:'div', ADDRESS:'div' };
const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'FORM']);
const BLOCKS = new Set(['div', 'h2', 'h3', 'ul', 'ol', 'li']);
const ZW = /​/g;

export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// an old plain-text note as formatted text: one line per row
export function plainToHtml(text){
  const s = String(text || '');
  return s ? s.split('\n').map(l => '<div>' + (esc(l) || '<br>') + '</div>').join('') : '';
}

function parse(html){ return new DOMParser().parseFromString('<!doctype html><body>' + String(html || ''), 'text/html').body; }

// The kept formatting of any HTML (typed, pasted, received or stored), as an HTML string.
export function cleanHtml(html){ return cleanNode(typeof html === 'string' ? parse(html) : html); }
function cleanNode(node){
  let s = '';
  for (const c of node.childNodes){
    if (c.nodeType === 3){ s += esc(c.data.replace(ZW, '')); continue; }
    if (c.nodeType !== 1 || DROP.has(c.tagName)) continue;
    const tag = TAGS[c.tagName];
    if (tag === 'br'){ s += '<br>'; continue; }
    const inner = cleanNode(c);
    // bold, italic, underline and strikethrough set by a style (text pasted from other apps)
    const st = c.style || {}, wrap = [];
    const fw = String(st.fontWeight || ''); if (tag !== 'b' && tag !== 'h2' && tag !== 'h3' && (fw === 'bold' || +fw >= 600)) wrap.push('b');
    if (tag !== 'i' && st.fontStyle === 'italic') wrap.push('i');
    const td = String(st.textDecorationLine || st.textDecoration || '');
    if (tag !== 'u' && /underline/.test(td)) wrap.push('u');
    if (tag !== 's' && /line-through/.test(td)) wrap.push('s');
    let out = inner;
    for (const w of wrap) out = '<' + w + '>' + out + '</' + w + '>';
    if (!tag){ s += out; continue; }
    let attrs = '';
    if (tag === 'span'){
      const cls = String(c.getAttribute('class') || '').split(/\s+/).filter(x => SPAN_CLASS.test(x));
      const keep = []; for (const k of ['c', 'h', 'fs']){ const x = cls.filter(v => v.startsWith(k + '-')).pop(); if (x) keep.push(x); }
      if (!keep.length || !out){ s += out; continue; }
      attrs = ' class="' + keep.join(' ') + '"';
    }
    if (tag === 'ul' && /(^|\s)checks(\s|$)/.test(c.getAttribute('class') || '')) attrs = ' class="checks"';
    if (tag === 'li' && c.getAttribute('data-checked') === '1') attrs = ' data-checked="1"';
    const dir = c.getAttribute('dir');
    if (BLOCKS.has(tag) && (dir === 'rtl' || dir === 'ltr' || dir === 'auto')) attrs += ' dir="' + dir + '"';
    if (tag !== 'div' && tag !== 'li' && !out) continue;   // empty bold, empty list…
    s += '<' + tag + attrs + '>' + out + '</' + tag + '>';
  }
  return s;
}

// The plain text of formatted text: one line per row, list rows start with •, 1. or ☐/☑ so History can show them.
export function htmlToText(html){
  const root = typeof html === 'string' ? parse(html) : html, lines = [];
  let line = '';
  const brk = () => { lines.push(line); line = ''; };
  const walk = n => {
    for (const c of n.childNodes){
      if (c.nodeType === 3){ const parts = c.data.replace(ZW, '').split('\n'); parts.forEach((p, i) => { if (i) brk(); line += p; }); continue; }
      if (c.nodeType !== 1 || DROP.has(c.tagName)) continue;
      const tag = TAGS[c.tagName];
      if (tag === 'br'){ brk(); continue; }
      if (!BLOCKS.has(tag)){ walk(c); continue; }
      if (line !== '') brk();
      if (tag === 'li'){
        const p = c.parentElement, items = p ? [...p.children].filter(x => x.tagName === 'LI') : [c];
        line += !p || p.tagName !== 'OL' ? (p && /(^|\s)checks(\s|$)/.test(p.className) ? (c.getAttribute('data-checked') === '1' ? '☑ ' : '☐ ') : '• ')
          : (items.indexOf(c) + 1) + '. ';
      }
      walk(c);
      if (line !== '') brk();
    }
  };
  walk(root);
  if (line !== '') brk();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join('\n');
}

// the HTML to show for a note or a version: its formatting, or its plain text for notes from before v119
export const noteHtml = n => (n && n.html) ? cleanHtml(n.html) : plainToHtml(n && n.body);

// ---- the editor ----
const ICON = {
  bullets: '<svg viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.6" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1.6" fill="currentColor" stroke="none"/><path d="M10 7h10M10 12h10M10 17h10"/></svg>',
  numbers: '<svg viewBox="0 0 24 24"><path d="M10 7h10M10 12h10M10 17h10"/><text x="2.4" y="9.2" font-size="6.6" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui">1</text><text x="2.2" y="14.4" font-size="6.6" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui">2</text><text x="2.2" y="19.6" font-size="6.6" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui">3</text></svg>',
  checks: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="6" height="6" rx="1.5"/><path d="m3.8 7 1.4 1.4L7.6 5.6"/><rect x="2.5" y="14" width="6" height="6" rx="1.5"/><path d="M12 7h9M12 17h9"/></svg>',
  indent: '<svg viewBox="0 0 24 24"><path d="M10 6h11M10 12h11M10 18h11M3 8.5 6.5 12 3 15.5"/></svg>',
  outdent: '<svg viewBox="0 0 24 24"><path d="M10 6h11M10 12h11M10 18h11M6.5 8.5 3 12l3.5 3.5"/></svg>',
  clear: '<svg viewBox="0 0 24 24"><path d="M6 5h12M12 5 8.5 19M4 20l16-16" /></svg>',
};
const btn = (cls, html, label) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'rt-b ' + cls; b.innerHTML = html;
  b.setAttribute('aria-label', label); b.title = label;
  b.addEventListener('pointerdown', e => e.preventDefault());   // keep the text selected and the keyboard up
  b.addEventListener('mousedown', e => e.preventDefault());
  return b;
};
const blockOf = (ed, n) => { for (; n && n !== ed; n = n.parentNode) if (n.nodeType === 1 && /^(DIV|P|H2|H3|LI)$/.test(n.tagName)) return n; return null; };
const closest = (ed, n, sel) => { for (; n && n !== ed; n = n.parentNode) if (n.nodeType === 1 && n.matches(sel)) return n; return null; };

// Where the selection is, as character counts from the start of the editor (kept when its HTML is replaced).
export function getOffsets(ed){
  const s = getSelection(); if (!s.rangeCount) return null;
  const r = s.getRangeAt(0); if (!ed.contains(r.startContainer)) return null;
  const at = (node, off) => { const x = document.createRange(); x.selectNodeContents(ed); x.setEnd(node, off); return x.toString().length; };
  return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
}
export function setOffsets(ed, o){
  if (!o) return;
  const find = n => { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let t, left = n, last = null;
    while ((t = w.nextNode())){ last = t; if (left <= t.data.length) return [t, left]; left -= t.data.length; }
    return last ? [last, last.data.length] : [ed, ed.childNodes.length]; };
  const r = document.createRange(), [a, ao] = find(o[0]), [b, bo] = find(o[1]);
  try { r.setStart(a, ao); r.setEnd(b, bo); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) {}
}

// Makes `ed` (a contenteditable div) a formatted-text editor; returns its toolbar. onChange runs after each change.
export function richEditor(ed, { t, onChange }){
  ed.contentEditable = 'true';
  ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true');
  try { document.execCommand('styleWithCSS', false, false); document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (e) {}
  let saved = null, pop = null;
  const inEd = r => r && ed.contains(r.startContainer) && ed.contains(r.endContainer);
  const remember = () => { const s = getSelection(); if (s.rangeCount && inEd(s.getRangeAt(0))) saved = s.getRangeAt(0).cloneRange(); };
  const onSel = () => { if (!ed.isConnected) return document.removeEventListener('selectionchange', onSel); remember(); refresh(); };
  document.addEventListener('selectionchange', onSel);
  // put the cursor back in the text before a button does its work
  const focus = () => {
    if (document.activeElement !== ed) ed.focus({ preventScroll: true });
    const s = getSelection();
    if (saved && (!s.rangeCount || !inEd(s.getRangeAt(0)))){ s.removeAllRanges(); s.addRange(saved); }
    if (!s.rangeCount || !inEd(s.getRangeAt(0))){ const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  };
  const changed = () => { remember(); refresh(); onChange(); };
  const exec = (cmd, val) => { focus(); document.execCommand(cmd, false, val); changed(); };
  const range = () => { const s = getSelection(); return s.rangeCount ? s.getRangeAt(0) : null; };

  // colour, highlight or size: wrap each selected piece of text in a span with that class
  function applyClass(kind, value){
    focus();
    const r = range(); if (!r) return;
    const cls = kind + '-' + value;
    if (r.collapsed){
      // nothing selected: what is typed next gets it
      const sp = document.createElement('span'); sp.className = cls; sp.textContent = '​';
      r.insertNode(sp); const nr = document.createRange(); nr.setStart(sp.firstChild, 1); nr.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(nr); changed(); return;
    }
    const texts = [], w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) if (r.intersectsNode(n) && n.data.length) texts.push(n);
    let first = null, last = null;
    for (let x of texts){
      let a = x === r.startContainer ? r.startOffset : 0, b = x === r.endContainer ? r.endOffset : x.data.length;
      if (a >= b) continue;
      if (b < x.data.length) x.splitText(b);
      if (a > 0) x = x.splitText(a);
      const p = x.parentNode;
      // already inside a span of its own: change that span's class
      if (p.tagName === 'SPAN' && p.childNodes.length === 1){ p.className = (p.className.split(/\s+/).filter(c => c && !c.startsWith(kind + '-')).concat(cls)).join(' '); }
      else { const sp = document.createElement('span'); sp.className = cls; p.insertBefore(sp, x); sp.appendChild(x); }
      first = first || x; last = x;
    }
    if (first){ const nr = document.createRange(); nr.setStart(first, 0); nr.setEnd(last, last.data.length); const s = getSelection(); s.removeAllRanges(); s.addRange(nr); }
    changed();
  }
  function setBlock(tag){
    focus();
    const r = range(), b = r && blockOf(ed, r.startContainer);
    // keep the cursor where it was (some browsers move it to the start of the row)
    const at = getOffsets(ed);
    document.execCommand('formatBlock', false, b && b.tagName === tag.toUpperCase() ? 'div' : tag);
    setOffsets(ed, at); changed();
  }
  // bullets, numbers or a checklist; the same button again turns it back into plain rows
  function setList(kind){
    focus();
    const r = range(), list = r && closest(ed, r.startContainer, 'ul,ol');
    const now = !list ? '' : list.tagName === 'OL' ? 'numbers' : list.classList.contains('checks') ? 'checks' : 'bullets';
    if (now === kind){ document.execCommand(kind === 'numbers' ? 'insertOrderedList' : 'insertUnorderedList'); return changed(); }
    if (list && now !== 'numbers' && kind !== 'numbers'){ list.classList.toggle('checks', kind === 'checks'); if (kind !== 'checks') list.querySelectorAll('li[data-checked]').forEach(li => li.removeAttribute('data-checked')); return changed(); }
    const had = new Set(ed.querySelectorAll('ul'));
    document.execCommand(kind === 'numbers' ? 'insertOrderedList' : 'insertUnorderedList');
    if (kind === 'checks'){
      const r2 = range(), l2 = r2 && closest(ed, r2.startContainer, 'ul');
      for (const u of new Set([l2, ...[...ed.querySelectorAll('ul')].filter(u => !had.has(u))])) if (u){ u.classList.add('checks'); u.removeAttribute('style'); }
    }
    changed();
  }
  function clearFormat(){
    focus();
    document.execCommand('removeFormat');
    const r = range();
    if (r && !r.collapsed){
      // spans entirely inside the selection lose their colour, highlight and size
      ed.querySelectorAll('span').forEach(sp => { if (r.intersectsNode(sp)){ const x = document.createRange(); x.selectNodeContents(sp);
        if (r.compareBoundaryPoints(Range.START_TO_START, x) <= 0 && r.compareBoundaryPoints(Range.END_TO_END, x) >= 0) sp.replaceWith(...sp.childNodes); } });
      // still inside a coloured, highlighted or sized span: the plain look wins for the selection
      for (const [k, v] of [['c', 'def'], ['h', 'none'], ['fs', 'n']])
        if (closest(ed, r.commonAncestorContainer, 'span.' + KIND[k].map(x => k + '-' + x).join(',span.'))) applyClass(k, v);
      const b = blockOf(ed, r.startContainer); if (b && /^H[23]$/.test(b.tagName)) document.execCommand('formatBlock', false, 'div');
    }
    changed();
  }

  // ---- toolbar ----
  const bar = document.createElement('div'); bar.className = 'rt-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', t('fmtBar'));
  const row = document.createElement('div'); row.className = 'rt-row';
  const mk = (id, cls, html, key, fn) => { const b = btn(cls, html, t(key)); b.id = id; b.onclick = () => { closePop(); fn(); }; row.appendChild(b); return b; };
  const sep = () => row.appendChild(Object.assign(document.createElement('span'), { className: 'rt-sep' }));
  const pAa = btn('rt-aa', '<span>A</span><span>a</span>', t('fmtText')); pAa.dir = 'ltr'; pAa.id = 'rtText'; row.appendChild(pAa);
  const pCol = btn('rt-col', '<span class="rt-a">A</span><span class="rt-swatch"></span>', t('fmtColour')); pCol.id = 'rtColour'; row.appendChild(pCol);
  sep();
  const bB = mk('rtBold', 'rt-bold', 'B', 'fmtBold', () => exec('bold'));
  const bI = mk('rtItalic', 'rt-ital', 'I', 'fmtItalic', () => exec('italic'));
  const bU = mk('rtUnder', 'rt-under', 'U', 'fmtUnderline', () => exec('underline'));
  sep();
  const bL = mk('rtBullets', '', ICON.bullets, 'fmtBullets', () => setList('bullets'));
  const bN = mk('rtNumbers', '', ICON.numbers, 'fmtNumbers', () => setList('numbers'));
  const bC = mk('rtChecks', '', ICON.checks, 'fmtChecks', () => setList('checks'));
  // moving a row in or out only means something in a list, so these two show only there
  const bOut = mk('rtOutdent', 'rt-flip rt-inlist', ICON.outdent, 'fmtOutdent', () => exec('outdent'));
  const bIn = mk('rtIndent', 'rt-flip rt-inlist', ICON.indent, 'fmtIndent', () => exec('indent'));
  bar.appendChild(row);

  function closePop(){ if (pop){ pop.remove(); pop = null; pAa.classList.remove('open'); pCol.classList.remove('open'); } }
  function openPop(which){
    const was = pop && pop.dataset.which; closePop(); if (was === which) return;
    pop = document.createElement('div'); pop.className = 'rt-pop'; pop.dataset.which = which; pop.setAttribute('role', 'group');
    const head = txt => { const h = document.createElement('div'); h.className = 'rt-ph'; h.textContent = txt; pop.appendChild(h); };
    const grid = cls => { const g = document.createElement('div'); g.className = 'rt-pg ' + cls; pop.appendChild(g); return g; };
    const choice = (g, cls, html, label, fn, on) => { const b = btn(cls + (on ? ' on' : ''), html, label); b.onclick = () => { fn(); closePop(); }; g.appendChild(b); return b; };
    const st = state();
    if (which === 'text'){
      pAa.classList.add('open');
      head(t('fmtStyle'));
      const g = grid('rt-styles');
      choice(g, 'rt-st h2', esc(t('fmtTitle')), t('fmtTitle'), () => setBlock('h2'), st.block === 'H2').id = 'rtH2';
      choice(g, 'rt-st h3', esc(t('fmtHeading')), t('fmtHeading'), () => setBlock('h3'), st.block === 'H3').id = 'rtH3';
      choice(g, 'rt-st', esc(t('fmtNormal')), t('fmtNormal'), () => setBlock('div'), !/^H[23]$/.test(st.block)).id = 'rtBody';
      head(t('fmtSize'));
      const g2 = grid('rt-sizes');
      for (const s of SIZES) choice(g2, 'rt-sz fs-' + s, 'A', t('fmtSize_' + s), () => applyClass('fs', s), st.size === s).id = 'rtSize-' + s;
      head(t('fmtMore'));
      const g3 = grid('rt-more');
      choice(g3, 'rt-st rt-strike', esc(t('fmtStrike')), t('fmtStrike'), () => exec('strikeThrough'), st.s).id = 'rtStrike';
      choice(g3, 'rt-st rt-clear', ICON.clear + '<span>' + esc(t('fmtClear')) + '</span>', t('fmtClear'), clearFormat, false).id = 'rtClear';
    } else {
      pCol.classList.add('open');
      head(t('fmtColour'));
      const g = grid('rt-colours');
      choice(g, 'rt-dot c-def', '', t('fmtDefault'), () => applyClass('c', 'def'), st.colour === 'def').id = 'rtC-def';
      for (const c of COLORS) choice(g, 'rt-dot c-' + c, '', t('col_' + c), () => applyClass('c', c), st.colour === c).id = 'rtC-' + c;
      head(t('fmtHighlight'));
      const g2 = grid('rt-colours');
      choice(g2, 'rt-dot h-none', '', t('fmtNoHighlight'), () => applyClass('h', 'none'), st.hl === 'none').id = 'rtH-none';
      for (const c of HIGHLIGHTS) choice(g2, 'rt-dot h-' + c, '', t('hl_' + c), () => applyClass('h', c), st.hl === c).id = 'rtH-' + c;
    }
    bar.insertBefore(pop, row);
  }
  pAa.onclick = () => openPop('text');
  pCol.onclick = () => openPop('colour');

  // what the text at the cursor looks like, so the buttons show it
  function state(){
    const r = range(), o = { block: '', size: 'n', colour: 'def', hl: 'none', list: '', b: false, i: false, u: false, s: false };
    if (!r || !inEd(r)) return o;
    const n = r.startContainer, b = blockOf(ed, n), seen = new Set(); o.block = b ? b.tagName : '';
    // the innermost span of each kind decides
    // bold, italic, underline and strikethrough from the tags around the cursor (a ticked row's line or a
    // heading's weight comes from the page's look, not from the text, so it doesn't count)
    for (let x = n; x && x !== ed; x = x.parentNode) if (x.nodeType === 1){ const k = { B:'b', STRONG:'b', I:'i', EM:'i', U:'u', S:'s', STRIKE:'s' }[x.tagName]; if (k) o[k] = true; }
    for (let x = n; x && x !== ed; x = x.parentNode) if (x.nodeType === 1 && x.tagName === 'SPAN'){
      for (const c of x.classList){ const [k, v] = c.split('-'); if (seen.has(k) || !KIND[k]) continue; seen.add(k); o[{ fs: 'size', c: 'colour', h: 'hl' }[k]] = v; }
    }
    const l = closest(ed, n, 'ul,ol'); o.list = !l ? '' : l.tagName === 'OL' ? 'numbers' : l.classList.contains('checks') ? 'checks' : 'bullets';
    return o;
  }
  function refresh(){
    if (!bar.isConnected) return;
    const s = state();
    bB.classList.toggle('on', s.b); bI.classList.toggle('on', s.i); bU.classList.toggle('on', s.u);
    bL.classList.toggle('on', s.list === 'bullets'); bN.classList.toggle('on', s.list === 'numbers'); bC.classList.toggle('on', s.list === 'checks');
    bar.classList.toggle('in-list', !!s.list);
    pCol.querySelector('.rt-swatch').className = 'rt-swatch c-' + s.colour;
    for (const b of row.querySelectorAll('.rt-b')) b.setAttribute('aria-pressed', b.classList.contains('on') ? 'true' : 'false');
  }

  // ---- typing ----
  ed.addEventListener('input', () => { refresh(); onChange(); });
  // a tick box on a checklist row: tapping it ticks the row, without moving the cursor or opening the keyboard
  const boxAt = e => {
    if (ed.contentEditable !== 'true') return null;
    const pt = e.changedTouches ? e.changedTouches[0] : e;
    for (const li of ed.querySelectorAll('ul.checks > li')){
      const rc = li.getBoundingClientRect(), rtl = getComputedStyle(li).direction === 'rtl';
      const x = rtl ? pt.clientX - rc.right : rc.left - pt.clientX;     // how far before the row's start edge
      if (x >= -2 && x <= 34 && pt.clientY >= rc.top && pt.clientY <= Math.min(rc.bottom, rc.top + 30)) return li;
    }
    return null;
  };
  let downOn = null;
  ed.addEventListener('pointerdown', e => { downOn = boxAt(e); if (downOn) e.preventDefault(); });
  ed.addEventListener('mousedown', e => { if (boxAt(e)) e.preventDefault(); });
  ed.addEventListener('touchend', e => { if (boxAt(e)) e.preventDefault(); }, { passive: false });
  ed.addEventListener('click', e => { if (boxAt(e)) e.preventDefault(); });
  ed.addEventListener('pointerup', e => {
    const li = boxAt(e); if (!li || li !== downOn) return; downOn = null;
    if (li.getAttribute('data-checked') === '1') li.removeAttribute('data-checked'); else li.setAttribute('data-checked', '1');
    onChange();
  });
  ed.addEventListener('keydown', e => {
    if (e.key === 'Tab' && closest(ed, getSelection().anchorNode, 'li')){ e.preventDefault(); exec(e.shiftKey ? 'outdent' : 'indent'); return; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey){
      const k = e.key.toLowerCase(), cmd = { b: 'bold', i: 'italic', u: 'underline' }[k];
      if (cmd){ e.preventDefault(); exec(cmd); }
    }
  });
  // a new checklist row starts unticked
  ed.addEventListener('keyup', e => {
    if (e.key !== 'Enter') return;
    const li = closest(ed, getSelection().anchorNode, 'ul.checks > li');
    if (li && li.getAttribute('data-checked') === '1' && !li.textContent.replace(ZW, '').trim()){ li.removeAttribute('data-checked'); onChange(); }
  });
  // pasted text keeps only the formatting a note can have
  ed.addEventListener('paste', e => {
    const d = e.clipboardData; if (!d) return;
    e.preventDefault();
    const html = d.getData('text/html');
    focus();
    if (html) document.execCommand('insertHTML', false, cleanHtml(html) || esc(d.getData('text/plain')));
    else document.execCommand('insertText', false, d.getData('text/plain'));
    changed();
  });
  ed.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ed) closePop(); }, 200));
  refresh();
  return { bar, refresh, closePop };
}

// Readers can't type, but the boxes on a checklist are still drawn; this stops the text being editable.
export function readOnlyNote(ed){ ed.contentEditable = 'false'; ed.removeAttribute('role'); }
