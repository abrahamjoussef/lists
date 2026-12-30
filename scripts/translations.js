// Tickwise app — English / Arabic text
// {name}-style placeholders are filled in by the app.

export const LANGS = ['en', 'ar'];

// Every text is kept in the database (server/Texts/TextStore.cs) and changed on the admin page (Texts tab).
// The server puts this page's English and Arabic texts into index.html (<script id="texts">), so they also
// work offline from the copy kept on the phone. The default wording is in server/Texts/seed/app.json.
const TEXTS = (() => {
  try { const x = JSON.parse(document.getElementById('texts').textContent); if (x && x.en) return x; } catch(e){}
  // A page without its words (kept from a half-finished deploy): drop the kept copy and load it again, once
  try {
    if (!sessionStorage.getItem('textsRetry')){
      sessionStorage.setItem('textsRetry', '1');
      Promise.resolve(self.caches && caches.keys()).then(ks => Promise.all((ks || []).map(k => caches.open(k).then(c => c.delete('index.html')))))
        .finally(() => location.reload());
    }
  } catch(e){}
  return { en: {}, ar: {} };
})();
// A page the old server filled during a deploy has the new labels but not their words, so key names like "payTitle"
// would show: drop that copy and load the page again, once (the new server answers by then)
(function wordsForEveryLabel(){
  if (!TEXTS.en || !Object.keys(TEXTS.en).length) return;
  const missing = [...document.querySelectorAll('[data-i18n],[data-i18n-ph],[data-i18n-aria]')]
    .some(e => [e.dataset.i18n, e.dataset.i18nPh, e.dataset.i18nAria].some(k => k && TEXTS.en[k] == null));
  if (!missing) return;
  try {
    if (sessionStorage.getItem('textsRetry')) return;
    sessionStorage.setItem('textsRetry', '1');
    Promise.resolve(self.caches && caches.keys()).then(ks => Promise.all((ks || []).map(k => caches.open(k).then(c => c.delete('index.html')))))
      .finally(() => location.reload());
  } catch(e){}
})();

// settings used to be saved under 'shop…' names: move them once to the new names
(function moveOldSettings(){
  try {
    const names = { shopLang:'listsLang', shopMode:'listsMode', shopOwner:'listsOwner', shopRegistered:'listsRegistered' };
    for (let i = localStorage.length - 1; i >= 0; i--){
      const k = localStorage.key(i);
      const nk = names[k] || (k && k.startsWith('shopList:') ? 'lastList:' + k.slice(9) : null);
      if (!nk) continue;
      if (localStorage.getItem(nk) == null) localStorage.setItem(nk, k === 'shopMode' && localStorage.getItem(k) === 'shop' ? 'tick' : localStorage.getItem(k));
      localStorage.removeItem(k);
    }
  } catch(e){}
})();

function detect(){
  try { const s = localStorage.getItem('listsLang'); if (LANGS.includes(s)) return s; } catch(e){}
  const n = (navigator.language || 'en').toLowerCase();
  return n.startsWith('ar') ? 'ar' : 'en';
}
export const lang = detect();
export const isAr = lang === 'ar';
export const dateLocale = isAr ? 'ar-u-ca-gregory-nu-latn' : undefined;

export function t(key, vars){
  let s = TEXTS[lang]?.[key] ?? TEXTS.en?.[key] ?? key;
  // v145: numbers in texts get thousands commas ("1,250 items"), with Latin digits like the rest of the app
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k]; return typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('en', { maximumFractionDigits: 2 }) : (v ?? ''); });
  return s;
}

// a text in both languages (searching categories finds them by either name)
export const tEach = key => [TEXTS.en?.[key], TEXTS.ar?.[key]].filter(Boolean);
export const tBoth = key => [TEXTS.en?.[key], TEXTS.ar?.[key]].filter(Boolean).join(' ');

// whether a text exists (list types only override some words)
export function has(key){ return TEXTS.en?.[key] != null; }

// counted phrases ("3 items"): the text n_{what}_{form}, where the form is one/other in English and
// zero (0), one (1), two (2), few (3–10) or other (11 and more) in Arabic; a missing form uses _other
function plural(what, n){
  const form = !isAr ? (n === 1 ? 'one' : 'other') : n === 0 ? 'zero' : n === 1 ? 'one' : n === 2 ? 'two' : n >= 3 && n <= 10 ? 'few' : 'other';
  const k = 'n_' + what + '_' + form;
  return t(has(k) ? k : 'n_' + what + '_other', { n, month: '{month}' });
}
export const itemsCount = n => plural('items', n);
export const itemsAdded = n => plural('added', n);
export const notesCount = n => plural('notes', n);
export const entriesCount = n => plural('entries', n);
export const expensesCount = n => plural('expenses', n);
export const peopleCount = n => plural('people', n);
export const contactsCount = n => plural('contacts', n);
// "27 days left in December" (today counts), "Last day of December" on the last day
export const daysLeftText = (n, month) => n <= 1 ? t('bLastDay', { month }) : plural('daysLeft', n).replace('{month}', month);
// a month started early: "37 days left until the end of January"
export const daysToEndText = (n, month) => plural('daysToEnd', n).replace('{month}', month);

// how often a reminder comes again: "Every hour", "Every 2 days" (minutes, see everyParts in list-logic.js)
export function everyText(min){
  const u = min % 10080 === 0 ? ['Week', 10080] : min % 1440 === 0 ? ['Day', 1440] : min % 60 === 0 ? ['Hour', 60] : ['Min', 1];
  return plural('every' + u[0], min / u[1]);
}

// the word for a unit ("kg", "bottles"): units_{id} when there is more than one, unit_{id} otherwise
export const unitLabel = (id, q) => t(q !== 1 && has('units_' + id) ? 'units_' + id : 'unit_' + id);

export function setLang(l){
  try { localStorage.setItem('listsLang', l); } catch(e){}
  location.reload();
}

// fill the fixed text in index.html (elements marked data-i18n / data-i18n-ph)
export function applyStatic(){
  document.documentElement.lang = lang;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  document.title = t('docTitle');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

// Arabic and Persian digits → 0-9, so "٢ خبز" works like "2 bread"
export function normDigits(s){
  return String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

// Arabic words used to guess the aisle of an item
export const AR_KEYWORDS = {
  produce: 'تفاح موز برتقال ليمون طماطم طماط بندورة بطاطس بطاطا بصل ثوم خيار خس جزر فلفل سبانخ بقدونس نعناع كزبرة فواكه فاكهة خضار خضروات عنب مانجو مانجا أفوكادو كوسا باذنجان تمر بلح فراولة بطيخ شمام زنجبيل رمان',
  dairy: 'حليب لبن زبادي روب جبن جبنة زبدة زبده قشطة كريمة بيض لبنة حلوم',
  meat: 'دجاج فراخ لحم لحمة غنم خروف بقر عجل سمك روبيان جمبري سلمون تونة نقانق سجق ديك مفروم',
  bakery: 'خبز صامولي عيش كعك كيك كرواسون توست تميس شابورة',
  pantry: 'رز أرز ارز مكرونة معكرونة دقيق طحين سكر ملح زيت زيتون بهارات كمون شاي قهوة فول عدس صلصة كاتشب مايونيز عسل مربى شوفان كورن خل طحينة حمص نودلز',
  frozen: 'مجمد مجمدة آيس ايسكريم بازلاء ناجتس',
  drinks: 'ماء مياه موية عصير مشروب مشروبات بيبسي كولا',
  snacks: 'شيبس شوكولاتة شوكولاته بسكويت كوكيز مكسرات حلويات حلاوة فشار',
  household: 'مناديل محارم ورق منظف صابون كلور أكياس اكياس قصدير اسفنج إسفنج معطر',
  personal: 'شامبو معجون فرشاة مزيل لوشن بلسم شفرات',
  baby: 'حفاضات حفاض حفايض',
};
