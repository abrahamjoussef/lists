// Colour themes. Loaded as a plain (non-module) script in <head> on every page, so the saved theme is
// applied before anything is drawn. It overrides the accent variables the pages already use:
//   --green (accent), --green-d (darker), --green-l (soft background), --green-hi (accent text on dark),
//   --hero-2 (end of the header gradient), --accent-dark (accent on the admin and terms pages in dark mode).
// da (optional): a lighter accent used in dark mode, for the very dark themes, so the accent still shows on the dark page.
// The variable names predate themes (the app was green); they now mean "accent".
// The choice is kept on this device (localStorage 'listsTheme'), like the language.
// v102: light or dark (localStorage 'listsMode': auto, light or dark). Auto follows the phone. Light and dark
// rewrite every '(prefers-color-scheme: dark)' rule in the page's style sheets so it always or never applies,
// and set html[data-theme], so no page needs a second copy of its dark colours.
(function(){
  var THEMES = {
    indigo: { a:'#4f46e5', d:'#3730a3', l:'#e0e7ff', dl:'#262a52', hi:'#a5b4fc', h2:'#3730a3', ad:'#818cf8', paper:'#c7d2fe', fold:'#a5b4fc', g1:'#6366f1' },
    ocean:  { a:'#0284c7', d:'#075985', l:'#e0f2fe', dl:'#0f3047', hi:'#7dd3fc', h2:'#075985', ad:'#38bdf8', paper:'#bae6fd', fold:'#7dd3fc', g1:'#0ea5e9' },
    sunset: { a:'#df4f36', d:'#a8361f', l:'#fde8e3', dl:'#47241d', hi:'#fda48f', h2:'#b8321f', ad:'#fb7a5c', paper:'#fed7aa', fold:'#fdba74', g1:'#fb8a5c' },
    plum:   { a:'#8b3fd9', d:'#6423a8', l:'#f1e7fd', dl:'#35214d', hi:'#d8b4fe', h2:'#5b21b6', ad:'#b57bf0', paper:'#e9d5ff', fold:'#d8b4fe', g1:'#a855f7' },
    green:  { a:'#1f8a5b', d:'#166b46', l:'#e3f3ea', dl:'#1c3a2b', hi:'#8fe0b6', h2:'#14603f', ad:'#3fb27f', paper:'#bbf7d0', fold:'#86efac', g1:'#2bb57a' },
    // v81: five more
    teal:   { a:'#0f8f86', d:'#0b6b64', l:'#dcf5f2', dl:'#123a37', hi:'#7ee0d4', h2:'#0b6b64', ad:'#2cc0b0', paper:'#ccfbf1', fold:'#99f6e4', g1:'#14b8a6' },
    rose:   { a:'#e0365f', d:'#a8173f', l:'#fde4ea', dl:'#45202b', hi:'#fda4b8', h2:'#9f1239', ad:'#fb6f8f', paper:'#fecdd3', fold:'#fda4af', g1:'#f43f5e' },
    amber:  { a:'#c26a06', d:'#8a4a04', l:'#fdf0d8', dl:'#3d2c12', hi:'#fcd28a', h2:'#92400e', ad:'#f0a030', paper:'#fde68a', fold:'#fcd34d', g1:'#f59e0b' },
    slate:  { a:'#4b5d73', d:'#334155', l:'#e5eaf1', dl:'#252e3a', hi:'#b4c3d6', h2:'#1e293b', ad:'#8aa0ba', paper:'#cbd5e1', fold:'#94a3b8', g1:'#64748b' },
    cocoa:  { a:'#8a5a3b', d:'#64402a', l:'#f3e8df', dl:'#3a2b22', hi:'#e0bfa5', h2:'#5c3a24', ad:'#c08a64', paper:'#ead7c6', fold:'#d6b597', g1:'#a9734d' },
    // v100: six more, in hues the first ten leave out (magenta, olive, dark blue, near black, burgundy, deep green)
    berry:  { a:'#b5179e', d:'#86106f', l:'#fbe4f6', dl:'#3f1a39', hi:'#f5a3e3', h2:'#701a75', ad:'#e15fc6', paper:'#f5d0fe', fold:'#f0abfc', g1:'#d946ef' },
    olive:  { a:'#5f7a1e', d:'#445a12', l:'#eef3dc', dl:'#2c3417', hi:'#c6dc86', h2:'#3f5212', ad:'#9cbf3c', paper:'#e6efc4', fold:'#cfe08f', g1:'#84a32c' },
    navy:   { a:'#1e3a8a', d:'#172b66', l:'#e1e8f8', dl:'#1b2540', hi:'#9fb6f0', h2:'#13235a', ad:'#6b8fe8', paper:'#c7d5f5', fold:'#9fb6f0', g1:'#2f55c4', da:'#3b5bc4' },
    graphite: { a:'#3f3f46', d:'#27272a', l:'#ececef', dl:'#2a2a2e', hi:'#d4d4d8', h2:'#18181b', ad:'#a1a1aa', paper:'#e4e4e7', fold:'#a1a1aa', g1:'#5b5b66', da:'#62626e' },
    wine:   { a:'#9b1d45', d:'#741334', l:'#f8e1e8', dl:'#3d1a25', hi:'#f4a3bb', h2:'#5e0f2a', ad:'#e0577f', paper:'#fbcfdc', fold:'#f4a3bb', g1:'#be2f5e', da:'#b8325c' },
    forest: { a:'#2f6b3a', d:'#21502a', l:'#e2efe3', dl:'#1d3321', hi:'#9fd3a8', h2:'#1a4223', ad:'#5fae6d', paper:'#cfe8d3', fold:'#9fd3a8', g1:'#3f8a4c', da:'#3a7d47' }
  };
  var ORDER = ['ocean', 'indigo', 'sunset', 'plum', 'green', 'teal', 'rose', 'amber', 'slate', 'cocoa', 'berry', 'olive', 'navy', 'graphite', 'wine', 'forest'];
  var DEFAULT = 'ocean';

  function saved(){ try { var s = localStorage.getItem('listsTheme'); if (THEMES[s]) return s; } catch (e) {} return DEFAULT; }

  // where the pages live relative to this script, so icons resolve from /, /about/, /admin/ and /terms/
  var base = (function(){ var s = document.currentScript && document.currentScript.src; return s ? s.replace(/scripts\/themes\.js.*$/, '') : '/'; })();
  function iconUrl(name){ return base + 'icons/theme-' + name + '.svg?v=109'; }

  function apply(name){
    if (!THEMES[name]) name = DEFAULT;
    var t = THEMES[name], root = document.documentElement;
    root.setAttribute('data-color', name);
    var dark = '--green-l:' + t.dl + (t.da ? ';--green:' + t.da : '');
    var css = ':root{--green:' + t.a + ';--green-d:' + t.d + ';--green-l:' + t.l + ';--green-hi:' + t.hi + ';--hero-2:' + t.h2 + ';--accent-dark:' + t.ad + '}'
      + '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){' + dark + '}}'
      + ':root[data-theme="dark"]{' + dark + '}';
    var st = document.getElementById('tw-theme');
    if (!st){ st = document.createElement('style'); st.id = 'tw-theme'; }
    st.textContent = css;
    // last in <head> (or appended once the body exists), so it wins over each page's own defaults
    (document.head || root).appendChild(st);
    if (st.sheet && st.sheet.cssRules && typeof MEDIA !== 'undefined') flip(st.sheet.cssRules, savedMode());
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t.a);
    var swap = function(){ var imgs = document.querySelectorAll('img[data-theme-icon]'); for (var i = 0; i < imgs.length; i++) imgs[i].src = iconUrl(name); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', swap); else swap();
    return name;
  }

  var MODES = ['auto', 'light', 'dark'];
  var DARK_Q = '(prefers-color-scheme: dark)';
  var MEDIA = { auto: DARK_Q, dark: DARK_Q + ', all', light: DARK_Q + ' and (prefers-color-scheme: light)' };
  function savedMode(){ try { var m = localStorage.getItem('listsMode'); if (MODES.indexOf(m) >= 0) return m; } catch (e) {} return 'auto'; }
  function isDark(){ var m = savedMode(); return m === 'dark' || (m === 'auto' && !!(window.matchMedia && matchMedia(DARK_Q).matches)); }
  function flip(rules, m){
    for (var i = 0; i < rules.length; i++){
      var r = rules[i];
      if (r.media && /prefers-color-scheme:\s*dark/.test(r.media.mediaText) && r.media.mediaText !== MEDIA[m]){
        try { r.media.mediaText = MEDIA[m]; } catch (e) {}
      }
      if (r.cssRules) flip(r.cssRules, m);
    }
  }
  function applyMode(){
    var m = savedMode(), root = document.documentElement;
    if (m === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', m);
    root.style.colorScheme = m === 'auto' ? '' : m;
    var sheets = document.styleSheets;
    for (var i = 0; i < sheets.length; i++){ var rules = null; try { rules = sheets[i].cssRules; } catch (e) {} if (rules) flip(rules, m); }
    return m;
  }
  function setMode(m){ if (MODES.indexOf(m) < 0) m = 'auto'; try { localStorage.setItem('listsMode', m); } catch (e) {} return applyMode(); }

  function set(name){ name = apply(name); try { localStorage.setItem('listsTheme', name); } catch (e) {} return name; }

  window.TickwiseThemes = { THEMES: THEMES, ORDER: ORDER, DEFAULT: DEFAULT, current: saved, set: set, apply: apply,
    MODES: MODES, mode: savedMode, setMode: setMode, isDark: isDark };
  apply(saved());
  applyMode();
  // style sheets that arrive after this script (later <link>s and <style>s, the page's own) get the same treatment
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyMode);
  window.addEventListener('load', applyMode);
})();
