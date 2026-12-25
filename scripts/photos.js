// Photos on items and notes. A picture from the camera or gallery is made small here (longest side 1280 px,
// JPEG, about 150 KB) with a 160 px thumbnail, then sent with the photo.add action (server/Actions/Actions.cs).
// Lists show the thumbnail kept on the item or note; the full photo comes from GET /api/photo when it is opened.
import { token } from './account.js?v=164';

const BIG = 1280, SMALL = 160, BIG_MAX = 300_000, SMALL_MAX = 16_000;

async function loadImage(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
// draws the picture at most `side` px on its longest side and returns base64 JPEG (without "data:...,")
function jpeg(img, side, maxBytes) {
  const w = img.width, h = img.height, k = Math.min(1, side / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  let q = 0.8, out = '';
  for (;;) {
    out = c.toDataURL('image/jpeg', q).split(',')[1] || '';
    if (out.length * 3 / 4 <= maxBytes || q <= 0.35) return out;
    q -= 0.1;
  }
}
/** A picked file -> { data, thumb } (both base64 JPEG). Throws if it isn't a picture the browser can read. */
export async function shrinkPhoto(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('not a picture');
  const img = await loadImage(file);
  try { return { data: jpeg(img, BIG, BIG_MAX), thumb: jpeg(img, SMALL, SMALL_MAX) }; }
  finally { if (img.close) img.close(); }
}
/**
 * A picture attached to a list (attachments.js): kept larger than an item's photo so a photographed page can still be read.
 * JPEGs are always drawn again, which also leaves out where the photo was taken; small PNG, GIF and WebP files stay as they are.
 * -> { file, name, thumb }; a picture this browser can't read (HEIC outside Apple's) goes as it is, without a thumbnail.
 */
const PAGE = 2400, PAGE_MAX = 2_500_000;
export async function shrinkForFile(file) {
  let img;
  try { img = await loadImage(file); } catch (e) { return { file, name: file.name, thumb: '' }; }
  try {
    const thumb = jpeg(img, SMALL, SMALL_MAX);
    if (/\.(png|gif|webp)$/i.test(file.name) && file.size <= PAGE_MAX) return { file, name: file.name, thumb };
    const bytes = Uint8Array.from(atob(jpeg(img, PAGE, PAGE_MAX)), c => c.charCodeAt(0));
    return { file: new Blob([bytes], { type: 'image/jpeg' }), name: file.name.replace(/\.[^.]*$/, '') + '.jpg', thumb };
  } finally { if (img.close) img.close(); }
}
export const thumbSrc = b64 => b64 ? 'data:image/jpeg;base64,' + b64 : '';

// the full photo, fetched once with the sign-in token and kept for this visit
const full = new Map();
export function photoSrc(path) {
  if (!full.has(path)) full.set(path, fetch('api/photo?path=' + encodeURIComponent(path), { headers: { Authorization: 'Bearer ' + token() } })
    .then(r => { if (!r.ok) throw new Error('photo ' + r.status); return r.blob(); })
    .then(b => URL.createObjectURL(b))
    .catch(e => { full.delete(path); throw e; }));
  return full.get(path);
}

/**
 * Opens a picker for one picture (the camera is one of the choices on phones); camera: straight to it; accept: other files.
 * The input stays on the page until the person has chosen: Safari may throw away one that is not on it while they are still
 * looking through their files, and then the file they pick never arrives.
 */
let picking = null;
export function pickPhoto({ camera = false, accept = 'image/*' } = {}) {
  if (picking) picking.remove();
  return new Promise(resolve => {
    const i = picking = document.createElement('input'); i.type = 'file'; i.hidden = true; i.accept = accept; if (camera) i.setAttribute('capture', 'environment');
    const done = file => { i.remove(); if (picking === i) picking = null; resolve(file); };
    i.onchange = () => done(i.files && i.files[0] || null);
    i.oncancel = () => done(null);
    document.body.appendChild(i);
    i.click();
  });
}

/**
 * The photo full screen: the thumbnail at once, the photo when it arrives.
 * opts: { path, thumb, alt, closeLabel, removeLabel, onRemove } (no onRemove: no Remove button)
 */
export function showPhoto(opts) {
  const old = document.getElementById('photoView'); if (old) old.remove();
  const v = document.createElement('div'); v.id = 'photoView'; v.className = 'photo-view'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
  const img = document.createElement('img'); img.alt = opts.alt || ''; img.src = thumbSrc(opts.thumb); img.className = 'loading';
  const bar = document.createElement('div'); bar.className = 'pv-bar';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'pv-btn'; close.id = 'photoClose'; close.textContent = '✕'; close.setAttribute('aria-label', opts.closeLabel || 'Close');
  bar.appendChild(close);
  const done = () => { v.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') done(); };
  if (opts.onRemove) {
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'pv-btn pv-rm'; rm.id = 'photoRemove'; rm.textContent = opts.removeLabel || 'Remove';
    rm.onclick = () => { done(); opts.onRemove(); };
    bar.appendChild(rm);
  }
  close.onclick = done; v.onclick = e => { if (e.target === v) done(); };
  document.addEventListener('keydown', key);
  v.append(bar, img); document.body.appendChild(v);
  photoSrc(opts.path).then(src => { img.src = src; img.classList.remove('loading'); }).catch(() => img.classList.add('failed'));
  close.focus();
}
