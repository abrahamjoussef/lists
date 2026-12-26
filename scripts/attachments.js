// Attachments on a checklist (v163): up to FILES_MAX photos or documents that belong to the whole list, in a strip
// above its items. What the strip shows comes from {list}/meta/files; the files themselves are sent to POST /api/file
// and opened through an address from GET /api/file/link (server/Actions/Actions.Files.cs).
// app.js says which list is open and what this person may do there (startAttachments), and calls drawFiles on every change.
import { token } from './account.js?v=166';
import { t, lang } from './translations.js?v=166';
import { pickPhoto, shrinkForFile, thumbSrc } from './photos.js?v=166';

export const FILES_MAX = 3, FILE_MAX = 10 * 1024 * 1024;   // the server has the same limits
const PICTURES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic'];
const KINDS = { pdf: ['PDF', 'pdf'], doc: ['Word', 'doc'], docx: ['Word', 'doc'], xls: ['Excel', 'xls'], xlsx: ['Excel', 'xls'], csv: ['CSV', 'xls'], ppt: ['PowerPoint', 'ppt'], pptx: ['PowerPoint', 'ppt'], txt: ['TXT', 'txt'] };
const BADGE = { doc: 'DOC', xls: 'XLS', ppt: 'PPT', pdf: 'PDF', txt: 'TXT' };
const dots = kinds => kinds.map(e => '.' + e).join(',');
const DOCS = dots(Object.keys(KINDS)), ACCEPT = DOCS + ',' + dots(PICTURES);
// An iPhone or iPad puts its own menu (Photo Library, Take Photo, Choose File) in front of any picker that takes pictures, and
// greys out the files that picker doesn't take. So there "Choose a file" asks for documents only, which opens Files at once,
// and "Choose a photo" takes documents too, for the Choose File in that menu.
const APPLE_PHONE = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const extOf = name => { const m = /\.([^.]+)$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
const isPicture = f => PICTURES.includes(f.ext);
// On an iPhone's Home Screen the app has no Back button, so opening a file there would leave the person stuck on it:
// the phone's own share sheet shows and saves it instead.
const homeScreenApp = () => navigator.standalone === true && !!navigator.canShare;

let app = null;             // { path, target, canEdit, setStatus, date }
let sending = null;         // { base, name, pct } while a file is on its way
let drawn = '';             // what the strip shows now, so it is only rebuilt when that changes
let sheet = null;           // { el, id, close }

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; if (onclick) b.onclick = onclick; return b; };

/** Reads {list}/meta/files into [{ id, name, ext, size, thumb, by, at }]. */
export const parseFiles = v => (v && Array.isArray(v.files) ? v.files : [])
  .filter(f => f && /^[\w-]{1,64}$/.test(String(f.id || '')) && f.name)
  .map(f => ({ id: String(f.id), name: String(f.name), ext: String(f.ext || extOf(f.name)), size: +f.size || 0, thumb: String(f.thumb || ''), by: String(f.by || ''), at: +f.at || 0 }))
  .slice(0, FILES_MAX);

/** 1.2 MB, 480 KB (at least 1 KB) */
export function fileSize(bytes) {
  const mb = bytes / 1048576, n = mb >= 1 ? Math.round(mb * 10) / 10 : Math.max(1, Math.round(bytes / 1024));
  return t(mb >= 1 ? 'fileMb' : 'fileKb', { n });
}

export function startAttachments(ctx) {
  app = ctx;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { e.preventDefault(); closeSheet(); } });
}

// the small square standing for a file: its picture, or the letters of its kind
function face(f) {
  const kind = KINDS[f.ext] || ['', 'txt'];
  const s = el('span', 'at-face ' + (f.thumb ? 'pic' : isPicture(f) ? 'img' : kind[1]));
  if (f.thumb) { const i = el('img'); i.src = thumbSrc(f.thumb); i.alt = ''; s.appendChild(i); }
  else s.textContent = isPicture(f) ? '🖼️' : BADGE[kind[1]];
  return s;
}

/** Draws the strip into `box`; files is null while the list's files aren't known yet, show says whether this page has one. */
export function drawFiles(box, files, show) {
  const base = app.path(''), edit = app.canEdit(), up = sending && sending.base === base ? sending : null;
  if (sheet && sheet.id && (!show || !files || !files.some(f => f.id === sheet.id))) closeSheet();   // someone removed it
  if (sheet && !sheet.id && (!show || !edit)) closeSheet();
  const visible = show && files && (files.length > 0 || edit);
  const key = visible ? JSON.stringify([base, edit, lang, files, up && up.name]) : '';
  if (key === drawn) return;
  drawn = key;
  box.classList.toggle('hidden', !visible); box.innerHTML = '';
  if (!visible) return;
  const n = files.length + (up ? 1 : 0), room = edit && n < FILES_MAX;
  box.classList.toggle('empty-strip', n === 0);
  const head = el('div', 'at-head'); head.append(el('span', null, '📎'), el('span', 'at-title', t('files')));
  if (n) head.appendChild(el('span', 'at-n', t('filesCount', { n: files.length, max: FILES_MAX })));
  box.appendChild(head);
  if (!n) { const b = button('at-first', '+ ' + t('fileAdd'), openAdd); b.id = 'fileAdd'; b.setAttribute('aria-label', t('fileAddTitle')); head.appendChild(b); return; }
  const row = el('div', 'at-row');
  for (const f of files) {
    const b = button('at-tile', null, () => openFile(f)); b.dataset.file = f.id; b.setAttribute('aria-label', t('fileOpenName', { name: f.name })); b.title = f.name;
    b.append(face(f), el('span', 'at-nm', f.name)); row.appendChild(b);
  }
  if (up) { const b = el('div', 'at-tile sending'); b.id = 'fileSending'; const s = el('span', 'at-face add', up.pct + '%'); s.id = 'filePct'; b.append(s, el('span', 'at-nm', up.name)); row.appendChild(b); }
  if (room && !up) { const b = button('at-tile', null, openAdd); b.id = 'fileAdd'; b.setAttribute('aria-label', t('fileAddTitle')); b.append(el('span', 'at-face add', '+'), el('span', 'at-nm', t('fileAdd'))); row.appendChild(b); }
  box.appendChild(row);
}

// ---- pop-ups ----
function closeSheet() { if (!sheet) return; const s = sheet; sheet = null; s.el.remove(); if (s.back && s.back.isConnected) s.back.focus({ preventScroll: true }); }
function openSheet(id, title, fileId) {
  closeSheet();
  const wrap = el('div', 'sheet at-sheet'); wrap.id = id; wrap.onclick = e => { if (e.target === wrap) closeSheet(); };
  const box = el('div', 'box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title); box.tabIndex = -1;
  wrap.appendChild(box);
  sheet = { el: wrap, id: fileId || '', back: document.activeElement };
  document.body.appendChild(wrap); box.focus({ preventScroll: true });
  return box;
}

function openAdd() {
  if (!app.canEdit() || sending) return;
  const box = openSheet('fileAddSheet', t('fileAddTitle'));
  box.appendChild(el('h3', null, t('fileAddTitle')));
  const choice = (id, icon, name, sub, pick) => {
    const b = button('at-choice', null, async () => { const p = pick(); closeSheet(); const f = await p; if (f) send(f); }); b.id = id;
    const tx = el('span'); tx.append(el('b', null, name), el('small', null, sub));
    b.append(el('span', 'at-ic', icon), tx); box.appendChild(b);
  };
  // a computer would only open its file window for "Take a photo"
  if (matchMedia('(pointer:coarse)').matches) choice('fileCamera', '📷', t('fileCamera'), t('fileCameraSub'), () => pickPhoto({ camera: true }));
  choice('filePhoto', '🖼️', t('filePhoto'), t('filePhotoSub'), () => pickPhoto(APPLE_PHONE ? { accept: 'image/*,' + DOCS } : {}));
  choice('fileDoc', '📄', t('fileDoc'), t('fileDocSub'), () => pickPhoto({ accept: APPLE_PHONE ? DOCS : ACCEPT }));
  box.appendChild(el('p', 'at-limit', t('fileLimit', { n: FILES_MAX })));
  const row = el('div', 'row'); row.appendChild(button(null, t('cancel'), closeSheet)); box.appendChild(row);
}

function openFile(f) {
  const box = openSheet('fileSheet', f.name, f.id), mine = sheet, path = app.path('files/' + f.id), target = app.target();
  const kind = isPicture(f) ? t('fileKindPhoto') : (KINDS[f.ext] || [f.ext.toUpperCase()])[0];
  const head = el('div', 'at-info'), tx = el('div');
  const name = el('h3', null, f.name); name.dir = 'auto';
  tx.append(name, el('p', 'sub', [kind, fileSize(f.size)].join(' · ')), el('p', 'sub', t('fileBy', { name: f.by, date: app.date(f.at) })));
  head.append(face(f), tx); box.appendChild(head);
  const note = el('p', 'at-err'); note.setAttribute('role', 'alert');
  const row = el('div', 'row at-acts');
  let picture = null;
  if (isPicture(f) && f.thumb) { picture = el('img', 'at-pic loading'); picture.src = thumbSrc(f.thumb); picture.alt = f.name; box.appendChild(picture); }
  box.append(note, row);
  const failed = e => { if (sheet !== mine) return; note.textContent = t(e && e.gone ? 'fileGone' : 'fileOpenFailed'); };

  if (homeScreenApp()) {
    const b = button('primary', t('fileGetting')); b.id = 'fileOpen'; b.disabled = true; row.appendChild(b);
    link(path).then(url => fetch(url + '&dl=1')).then(r => { if (!r.ok) throw new Error('file ' + r.status); return r.blob(); }).then(blob => {
      const file = new File([blob], f.name, { type: blob.type });
      if (picture && sheet === mine) { picture.src = URL.createObjectURL(blob); picture.classList.remove('loading'); picture.onload = () => URL.revokeObjectURL(picture.src); }
      if (!navigator.canShare({ files: [file] })) throw new Error('cannot share');
      b.textContent = t('fileOpenSave'); b.disabled = false;
      b.onclick = () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') failed(e); });
    }).catch(e => { b.textContent = t('fileOpenSave'); failed(e); });
  } else {
    // real links, so the browser opens and saves them as it does any other file; ready once the address has come
    const a = el('a', 'primary', t('fileOpen')); a.id = 'fileOpen'; a.target = '_blank'; a.rel = 'noopener';
    const s = el('a', null, t(matchMedia('(pointer:coarse)').matches ? 'fileSavePhone' : 'fileSave')); s.id = 'fileSave'; s.setAttribute('download', f.name);
    for (const x of [a, s]) { x.setAttribute('role', 'link'); x.setAttribute('aria-disabled', 'true'); row.appendChild(x); }
    link(path).then(url => {
      a.href = url; s.href = url + '&dl=1';
      for (const x of [a, s]) x.removeAttribute('aria-disabled');
      if (picture) { const full = new Image(); full.onload = () => { picture.src = full.src; picture.classList.remove('loading'); }; full.src = url; }
    }).catch(failed);
  }
  const foot = el('div', 'row');
  if (app.canEdit()) {
    // asks once more in place, so a slip of the thumb doesn't lose the file
    const d = button('danger', t('delete'), () => {
      if (!d.dataset.sure) { d.dataset.sure = '1'; d.textContent = t('fileDeleteSure'); return; }
      closeSheet(); app.remove(f, target);
    }); d.id = 'fileDelete'; foot.appendChild(d);
  }
  foot.appendChild(button(null, t('close'), closeSheet)); box.appendChild(foot);
}

async function link(path) {
  const r = await fetch('api/file/link?path=' + encodeURIComponent(path), { headers: { Authorization: 'Bearer ' + token() } });
  if (!r.ok) throw Object.assign(new Error('file ' + r.status), { gone: r.status === 404 || r.status === 403 });
  return (await r.json()).url;
}

// ---- sending ----
const WHY = { 'files-full': 'filesFull', 'file-too-big': 'fileTooBig', 'file-type': 'fileType', 'file-content': 'fileContent', 'files-too-many': 'filesTooMany', 'file-empty': 'fileEmpty', 'permission-denied': 'errPerm', archived: 'archivedMsg' };
async function send(picked) {
  if (!app.canEdit() || sending) return;
  if (navigator.onLine === false) return app.setStatus(t('fileOffline'), true);
  // fixed now: the person may open another list while the file is on its way
  const target = app.target(), base = app.path(''), id = app.newId();
  sending = { base, name: picked.name, pct: 0 }; app.redraw();
  try {
    let file = picked, thumb = '', name = picked.name;
    if (/^image\//.test(picked.type) || PICTURES.includes(extOf(name))) ({ file, name, thumb } = await shrinkForFile(picked));
    if (!KINDS[extOf(name)] && !PICTURES.includes(extOf(name))) throw { code: 'file-type' };
    if (!file.size) throw { code: 'file-empty' };
    if (file.size > FILE_MAX) throw { code: 'file-too-big' };
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...target, id })) form.append(k, v);
    if (thumb) form.append('thumb', thumb);
    form.append('file', file, name);
    await post(form, pct => { if (!sending) return; sending.pct = pct; const s = document.getElementById('filePct'); if (s && app.path('') === base) s.textContent = pct + '%'; });
    sending = null;
    if (app.path('') === base) app.added({ id, name, ext: extOf(name), size: file.size, thumb, at: Date.now() });
    app.setStatus(t('fileAdded'));
  } catch (e) { app.setStatus(t(WHY[e && e.code] || 'fileFailed', { n: FILES_MAX }), true); }
  finally { sending = null; app.redraw(); }
}
// XMLHttpRequest, because fetch can't say how much has been sent
function post(form, progress) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest(); x.open('POST', 'api/file'); x.setRequestHeader('Authorization', 'Bearer ' + token());
    x.upload.onprogress = e => { if (e.lengthComputable) progress(Math.min(99, Math.round(e.loaded / e.total * 100))); };
    x.onload = () => { if (x.status >= 200 && x.status < 300) return ok(); let code = ''; try { code = JSON.parse(x.responseText).code; } catch (e) {} fail({ code: code || (x.status === 413 ? 'file-too-big' : '') }); };
    x.onerror = x.onabort = () => fail({ code: '' });
    x.send(form);
  });
}
