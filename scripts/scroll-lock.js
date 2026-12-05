// Scroll lock: while any pop-up is open, the page behind it must not move.
// A pop-up is any visible .sheet (user menu, list settings, All lists, + New, Sharing, notifications, help,
// note editor, item editor, admin confirm boxes) or the admin page's .scrim behind the person panel.
// Instead of every pop-up remembering to lock and unlock, this watches the page and locks whenever one is showing,
// so new pop-ups are covered too. Classic script (not a module) so it runs on the app and the admin page.
//  - html/body overflow hidden stops wheel, keyboard and touch scrolling of the page (iOS Safari 16+ too);
//  - overscroll-behavior: contain on a pop-up and its scroll areas stops a scroll that reaches the end of a list
//    in the pop-up from carrying on to the page;
//  - on touch screens, a drag that starts on the dim backdrop or on a part of the pop-up that cannot scroll
//    is cancelled, which also covers older iPhones that ignore overflow hidden on the page.
(function(){
  const POPUPS = '.sheet, .scrim';
  const root = document.documentElement;
  let locked = false;

  const style = document.createElement('style');
  // only real scroll areas: on an overflow:hidden card it would also stop the pop-up itself from scrolling
  style.textContent = '.sheet,.sheet>.box,.drawer,.share-body,.help-body,.help-log,.n-list{overscroll-behavior:contain}'
    + 'html.scroll-locked,html.scroll-locked body{overflow:hidden!important;overscroll-behavior:none}';
  (document.head || root).appendChild(style);

  const isOpen = el => !el.hidden && !el.classList.contains('hidden') && el.getClientRects().length > 0;
  const anyOpen = () => [...document.querySelectorAll(POPUPS)].some(isOpen);

  function update(){
    const open = anyOpen();
    if (open === locked) return;
    locked = open;
    root.classList.toggle('scroll-locked', open);
  }

  // true when el (or a parent up to the pop-up) can still scroll in the direction of the drag
  function canScroll(el, dx, dy){
    for (; el && el !== document.body && el !== root; el = el.parentElement){
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1){
        if (Math.abs(dy) >= Math.abs(dx)){
          if (dy > 0 && el.scrollTop > 0) return true;                                     // finger down = scroll up
          if (dy < 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
          if (dy === 0) return true;
        }
      }
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && Math.abs(dx) > Math.abs(dy)) return true;
      if (el.matches(POPUPS)) break;
    }
    return false;
  }

  let sx = 0, sy = 0;
  document.addEventListener('touchstart', e => { const p = e.touches[0]; if (p){ sx = p.clientX; sy = p.clientY; } }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!locked || e.touches.length > 1) return;   // leave pinch-zoom alone
    const t = e.target;
    if (t && t.closest && t.closest('input[type=range]')) return;
    const p = e.touches[0];
    if (!canScroll(t, p.clientX - sx, p.clientY - sy)) e.preventDefault();
    sx = p.clientX; sy = p.clientY;
  }, { passive: false });

  function start(){
    update();
    new MutationObserver(update).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  window.scrollLockUpdate = update;   // for tests
})();
