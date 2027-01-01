// Pure logic used by app.js: no page, no server. Kept here so it can be tested (see tests/).
import { normDigits, AR_KEYWORDS } from "./translations.js?v=187";
import { TYPES } from "./list-types.js?v=187";

// supermarket sections (shopping lists)
export const CATS = [
  {id:'produce', label:'Fruit & Veg', e:'🥬'},
  {id:'dairy', label:'Dairy & Eggs', e:'🥛'},
  {id:'meat', label:'Meat & Fish', e:'🍗'},
  {id:'bakery', label:'Bakery', e:'🍞'},
  {id:'pantry', label:'Pantry', e:'🥫'},
  {id:'frozen', label:'Frozen', e:'🧊'},
  {id:'drinks', label:'Drinks', e:'🧃'},
  {id:'snacks', label:'Snacks', e:'🍫'},
  {id:'household', label:'Household', e:'🧻'},
  {id:'personal', label:'Personal care', e:'🧴'},
  {id:'baby', label:'Baby', e:'🍼'},
  {id:'other', label:'Other', e:'📦'},
];
export const KEYWORDS = {
  produce:'apple banana orange lemon lime tomato potato onion garlic cucumber lettuce carrot pepper spinach parsley mint coriander cilantro fruit veg vegetable grape mango avocado zucchini eggplant date dates berries strawberr watermelon melon herbs ginger',
  dairy:'milk laban yogurt yoghurt cheese butter cream egg eggs labneh halloumi feta',
  meat:'chicken beef lamb meat mince fish shrimp salmon tuna steak sausage turkey camel',
  bakery:'bread bun buns pita samoon croissant cake tortilla toast muffin',
  pantry:'rice pasta flour sugar salt oil olive spice spices cumin tea coffee beans lentil lentils sauce ketchup mayo honey jam cereal oats vinegar tahini hummus noodles',
  frozen:'frozen ice cream icecream peas nuggets fries',
  drinks:'water juice soda cola pepsi drink drinks',
  snacks:'chips chocolate biscuit biscuits cookies nuts snack snacks candy popcorn',
  household:'tissue tissues toilet paper detergent soap dish bleach bag bags foil cleaner sponge napkins',
  personal:'shampoo toothpaste toothbrush deodorant lotion conditioner razor',
  baby:'diaper diapers nappies wipes formula baby',
};

// ---- units: "2 kg rice", "rice 500g", "1.5 L milk" ----
// each unit has one id that is stored on the item; the words people type for it (English and Arabic) map to that id
export const UNITS = {
  kg:['kg','kgs','kilo','kilos','kilogram','kilograms','كيلو','كغ','كجم','كيلوغرام','كيلوجرام','كيلوغرامات'],
  g:['g','gr','gm','gram','grams','gramme','grammes','غ','غرام','جرام','غم','جم','غرامات'],
  l:['l','litre','litres','liter','liters','ltr','لتر','ليتر','لترات'],
  ml:['ml','مل','ملل'],
  lb:['lb','lbs','pound','pounds','رطل'],
  pack:['pack','packs','packet','packets','pkt','باكيت','باكيتات','عبوة','عبوات'],
  box:['box','boxes','علبة','علب'],
  bottle:['bottle','bottles','زجاجة','زجاجات','قنينة','قناني'],
  can:['can','cans','tin','tins','تنكة'],
  bag:['bag','bags','كيس','أكياس','اكياس'],
  dozen:['dozen','dozens','doz','دزينة','درزن'],
  bunch:['bunch','bunches','ربطة','ربطات','حزمة'],
  loaf:['loaf','loaves','رغيف','أرغفة'],
  piece:['pc','pcs','piece','pieces','حبة','حبات'],
};
export const UNIT_IDS = Object.keys(UNITS);
const UNIT_OF = new Map(Object.entries(UNITS).flatMap(([id,words])=>words.map(w=>[w.toLowerCase(),id])));
const UNIT_RX = [...UNIT_OF.keys()].sort((a,b)=>b.length-a.length).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
// units with small steps: + and − change these by 100 (grams, millilitres) instead of 1
export const qtyStep = unit => (unit==='g' || unit==='ml') ? 100 : 1;
export const QTY_MAX = 9999;
export const roundQty = q => Math.round(q*100)/100;
// "1,5" or "1.5" → 1.5 (Arabic decimal comma too)
const num = s => roundQty(+String(s).replace(/[,٫]/,'.'));

// ---- adding an item: "2 milk - full fat" → {name:'Milk', qty:2, unit:'', note:'full fat'} ----
export function parseItemText(raw){
  let text = normDigits(raw).trim(); if(!text) return null;
  let note = '';
  const dm = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dm){ text = dm[1].trim(); note = dm[2].trim().slice(0,120); }
  let qty = 1, unit = '';
  const N = '(\\d+(?:[.,٫]\\d+)?)';
  // with a unit: "2 kg rice", "2kg rice", "rice 2 kg", "rice 2kg"
  const u = text.match(new RegExp('^'+N+'\\s*('+UNIT_RX+')\\.?\\s+(?:of\\s+)?(.+)$','iu')) || text.match(new RegExp('^(.+?)\\s+'+N+'\\s*('+UNIT_RX+')\\.?$','iu'));
  const m = !u && (text.match(/^(\d+)\s*[x×]?\s+(.+)$/i) || text.match(/^(.+?)\s+[x×]?\s*(\d+)$/i));
  if (u){
    if (/^\d/.test(u[1]) && UNIT_OF.has(u[2].toLowerCase())){ qty=num(u[1]); unit=UNIT_OF.get(u[2].toLowerCase()); text=u[3]; }
    else { text=u[1]; qty=num(u[2]); unit=UNIT_OF.get(u[3].toLowerCase()); }
    if (!(qty>0)) { qty=1; unit=''; }
  }
  else if (m){ if (/^\d+$/.test(m[1])){ qty=+m[1]; text=m[2]; } else { text=m[1]; qty=+m[2]; } }
  qty = Math.min(qty, QTY_MAX);
  text = text.charAt(0).toUpperCase()+text.slice(1);
  return {name:text, qty, unit, note};
}
// what to show for an item's amount: "2 kg", "500 g", "×3" (no unit), '' for a single item with no unit
// label(unitId, qty) gives the unit's word in the person's language
export function fmtQty(it, label, lang){
  const q = +it.qty || 1;
  const n = q.toLocaleString(lang==='ar'?'ar':'en', {maximumFractionDigits:2});
  if (it.unit) return n+' '+label(it.unit, q);
  return q>1 ? '×'+n : '';
}
// typing an item back in the same form it was parsed from (History "add again")
export function itemText(it){
  const u = it.unit && UNITS[it.unit] ? ' '+UNITS[it.unit][0] : '';
  return ((it.qty>1 || u) ? it.qty+u+' ' : '')+it.name+(it.note?' - '+it.note:'');
}
// ---- budgets: spending by category; split costs: who paid what ----
// one fixed colour per category, so a category keeps its colour whatever else is spent (light, dark)
export const BUDGET_COLORS = {
  b_food:['#257de0','#338ced'], b_dining:['#f47230','#e76624'], b_transport:['#00b894','#00a888'], b_bills:['#f2a600','#d28e05'],
  b_home:['#ee7fac','#e24d8b'], b_health:['#008a17','#0aac23'], b_shopping:['#6a4ce2','#9887ef'], b_kids:['#a0663a','#c48a5c'], b_fun:['#ec4647','#eb6263'],
  b_clothes:['#8e24aa','#b55fcf'], b_care:['#9ccc65','#aed581'], b_gifts:['#ad1457','#d6407c'], b_travel:['#00838f','#26a6b3'],
  b_subs:['#455a64','#78909c'], b_edu:['#283593','#6f7fd6'], b_charity:['#b39ddb','#c5b3e6'], b_pets:['#c0ca33','#d4e157'],
  // v146: more categories
  b_coffee:['#795548','#a1887f'], b_fuel:['#d84315','#ff7043'], b_car:['#546e7a','#90a4ae'], b_rent:['#5d4037','#8d6e63'],
  b_phone:['#0277bd','#4fc3f7'], b_tech:['#3949ab','#7986cb'], b_sport:['#2e7d32','#66bb6a'], b_events:['#e91e63','#f06292'],
  b_helper:['#6d4c41','#a1887f'], b_gov:['#37474f','#78909c'], b_savings:['#f9a825','#fdd835'], b_loans:['#c62828','#ef5350'],
  b_family:['#ff8f00','#ffb74d'], b_furniture:['#8d6e63','#bcaaa4'], b_laundry:['#4dd0e1','#80deea'], b_insurance:['#1565c0','#64b5f6'],
  b_work:['#424242','#9e9e9e'], b_hajj:['#00695c','#4db6ac'], b_stationery:['#ff6f00','#ffa726'], b_water:['#0288d1','#29b6f6'],
  other:['#8a8f98','#7b8089'],
};
// entries left out of the totals (kept in the list, shown greyed, not added up anywhere)
export const counted = e => !(e && e.excluded);
// the category an entry counts under: the one it has, unless that is "Other" and nobody chose it by hand;
// then it is guessed from the entry's name (entries saved before budgets had categories all say "Other")
export function entryCat(e, type){
  const c = e && e.cat;
  if (c && c !== 'other' && BUDGET_COLORS[c]) return c;
  if (c === 'other' && e.catSet) return 'other';
  return guessCat(String((e && e.name) || ''), type || 'budget');
}
// money spent per category (money back is left out), biggest first, with the share of the total
export function spendByCat(entries, type){
  const by = new Map();
  for (const e of entries){ if (!spending(e)) continue; const a = +e.amount||0; if (a <= 0) continue; const c = entryCat(e, type); by.set(c, (by.get(c)||0) + a); }
  const total = [...by.values()].reduce((s,v)=>s+v, 0);
  return [...by].map(([cat, amount]) => ({cat, amount:Math.round(amount*100)/100, pct: total ? Math.round(amount/total*1000)/10 : 0})).sort((a,b)=>b.amount-a.amount);
}
// split costs: a payment between two people ("Amr paid Sara 50") rather than something bought
export const isPayment = e => !!(e && e.pay);
// what counts as spending: counted in the totals and not a payment between people
export const spending = e => counted(e) && !isPayment(e);
// who paid how much, each person's share, and the fewest payments that settle it
// people: [{uid, name}] (everyone sharing the budget); payer of an entry: its paidBy name, else who added it.
// An expense is shared equally by everyone, or only by the people in its forNames.
// A payment (pay: true) from paidBy to paidTo moves money between two people: it isn't spending.
export function splitBudget(entries, people){
  const payer = e => e.paidBy || e.addedBy || '';
  const names = people.map(p=>p.name);
  // everyone who appears: the people sharing it, and anyone who paid or was paid before they left
  const all = [...new Set([...names, ...(entries||[]).filter(counted).flatMap(e => isPayment(e) ? [payer(e), e.paidTo||''] : [payer(e)]).filter(Boolean)])];
  const row = new Map(all.map(n=>[n, {name:n, paid:0, share:0, sent:0, got:0}]));
  let total = 0, custom = false;
  for (const e of entries||[]){
    if (!counted(e)) continue;
    const a = +e.amount||0, who = payer(e);
    if (isPayment(e)){
      if (!who || !e.paidTo || who===e.paidTo) continue;
      row.get(who).sent += a; row.get(e.paidTo).got += a; continue;
    }
    if (!who) continue;
    total += a; row.get(who).paid += a;
    const among = Array.isArray(e.forNames) ? [...new Set(e.forNames.filter(n=>row.has(n)))] : [];
    if (among.length && among.length < all.length) custom = true;
    const by = among.length ? among : all;
    for (const n of by) row.get(n).share += a/by.length;
  }
  const r2 = v => Math.round(v*100)/100;
  const rows = [...row.values()].map(x => ({name:x.name, paid:r2(x.paid), share:r2(x.share), sent:r2(x.sent), got:r2(x.got), balance:r2(x.paid - x.share + x.sent - x.got)}));
  const owe = rows.filter(r=>r.balance<-0.004).map(r=>({...r, left:-r.balance})).sort((a,b)=>b.left-a.left);
  const get = rows.filter(r=>r.balance>0.004).map(r=>({...r, left:r.balance})).sort((a,b)=>b.left-a.left);
  const moves = [];
  for (const o of owe){
    for (const g of get){
      if (o.left < 0.005) break; if (g.left < 0.005) continue;
      const x = Math.min(o.left, g.left); o.left -= x; g.left -= x;
      moves.push({from:o.name, to:g.name, amount:r2(x)});
    }
  }
  const share = all.length ? total/all.length : 0;
  return {total:r2(total), share:r2(share), custom, rows, moves, payments: rows.some(r=>r.sent||r.got)};
}

// ---- recipe → shopping items: one ingredient per line ----
// kitchen measures stay in the note ("2 cups"); shop units (kg, g, L, ml…) become the item's amount
const KITCHEN = ['cups','cup','tablespoons','tablespoon','tbsp','tbs','teaspoons','teaspoon','tsp','pinch','pinches','handful','handfuls','cloves','clove','slices','slice','sprigs','sprig','dash',
  'كوب','أكواب','اكواب','ملعقة كبيرة','ملاعق كبيرة','ملعقة صغيرة','ملاعق صغيرة','ملعقة','ملاعق','رشة','حفنة','فص','فصوص','شريحة','شرائح'];
const KITCHEN_RX = new RegExp('^(?:((?:\\d+\\s+)?\\d+(?:[.,/]\\d+)?|[½¼¾⅓⅔])\\s*)?('+KITCHEN.map(w=>w.replace(/ /g,'\\s+')).join('|')+')\\.?\\s+(?:of\\s+)?(.+)$','iu');
const FRACTIONS = {'½':'1/2','¼':'1/4','¾':'3/4','⅓':'1/3','⅔':'2/3'};
// lines that start or end the ingredients part
const RECIPE_HEAD = /^(ingredients?|for the [\w\s]+|المكونات|المقادير)\s*:?$/i;
const RECIPE_STOP = /^(method|directions?|instructions?|steps?|preparation|how to make|الطريقة|طريقة التحضير|التحضير|الخطوات)(?=[\s:.]|$)/i;
export function parseRecipe(raw){
  const out = [], seen = new Set();
  let lines = normDigits(String(raw||'')).split(/\r?\n/);
  // a recipe with an "Ingredients" heading: what comes before it is the title and the story
  const head = lines.findIndex(l => RECIPE_HEAD.test(l.trim()));
  if (head > 0) lines = lines.slice(head);
  for (let line of lines){
    line = line.replace(/[\u200e\u200f]/g,'').trim();
    if (!line) continue;
    if (RECIPE_STOP.test(line)) break;
    if (RECIPE_HEAD.test(line) || /:$/.test(line)) continue;
    line = line.replace(/^([-*•·▪◦–—]|\d+[.)])\s+/, '').replace(/^\[\s?[x ]?\]\s*/i,'').trim();
    for (const [k,v] of Object.entries(FRACTIONS)) line = line.replace(k, v);
    if (!line || line.length > 120) continue;
    // "salt and pepper to taste", "(optional)": what follows the name goes in the note
    let note = '';
    const extra = line.match(/^(.+?)\s*(?:[,،]\s*|\s+\(|\s+[-–—]\s+)(.+?)\)?$/);
    if (extra){ line = extra[1].trim(); note = extra[2].trim(); }
    line = line.replace(/\s+(to taste|as needed|optional)$/i, m => { note = (note ? note+', ' : '') + m.trim(); return ''; });
    let it;
    const k = line.match(KITCHEN_RX);
    if (k){
      const name = k[3].trim();
      it = {name:name.charAt(0).toUpperCase()+name.slice(1), qty:1, unit:'', note:[(k[1] ? k[1]+' ' : '')+k[2], note].filter(Boolean).join(', ')};
    } else {
      // "1/2 onion" → one onion; "2 1/2 kg" → 2.5 kg
      line = line.replace(/^(\d+)\s+(\d+)\/(\d+)/, (_,a,b,c)=>String(+a + b/c)).replace(/^(\d+)\/(\d+)/, (_,a,b)=>String(Math.max(1, Math.round(a/b*100)/100)));
      it = parseItemText(line); if (!it) continue;
      if (note) it.note = (it.note ? it.note+', ' : '') + note;
    }
    it.note = it.note.slice(0,120);
    const key = it.name.toLowerCase();
    if (!it.name || seen.has(key)) continue;
    seen.add(key); out.push(it);
  }
  return out.slice(0, 60);
}

// ---- reminders that come again: "every" = minutes between reminders, from the due time until the item is ticked ----
export const EVERY_MIN = 15, EVERY_MAX = 525600;
export const EVERY_PRESETS = [15, 30, 60, 120, 240, 480, 720, 1440, 2880, 10080];
export const EVERY_UNITS = { week:10080, day:1440, hour:60, min:1 };
export const okEvery = m => Number.isInteger(m) && m >= EVERY_MIN && m <= EVERY_MAX;
// the first reminder time after now (the server does the same, Push/Reminders.cs NextAt)
export function nextRemind(at, every, now){
  const step = every * 60000; let next = at + step;
  if (next <= now) next += Math.ceil((now - next + 1) / step) * step;
  return next;
}
// "until 20:00" for a reminder due at dueMs: that time on the due day, or the next day if it is earlier than the due time
export function untilFrom(dueMs, hhmm){
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm||''); if (!m || !dueMs) return null;
  const d = new Date(dueMs); d.setHours(+m[1], +m[2], 0, 0);
  if (d.getTime() < dueMs) d.setDate(d.getDate() + 1);
  return d.getTime();
}
// ---- reminders (lists of type "reminders"): each item is something to be reminded of at its due time ----
// sections in time order: overdue, today, later, no time yet, then done; open ones soonest first
export function reminderGroups(items, now){
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const open = items.filter(i => !i.done), byDue = (a, b) => (+a.due) - (+b.due) || String(a.name).localeCompare(String(b.name));
  return [
    ['rOverdue', open.filter(i => i.due && +i.due <= now).sort(byDue)],
    ['rToday', open.filter(i => i.due && +i.due > now && +i.due <= end.getTime()).sort(byDue)],
    ['rLater', open.filter(i => i.due && +i.due > end.getTime()).sort(byDue)],
    ['rNoTime', open.filter(i => !i.due).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))],
    ['rDone', items.filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))],
  ].filter(g => g[1].length);
}
// for My pocket and the title: how many are still to come, and the next one
export function reminderSummary(items, now){
  const open = items.filter(i => !i.done);
  const next = open.filter(i => i.due && +i.due > now).sort((a, b) => a.due - b.due)[0] || null;
  return { open: open.length, done: items.length - open.length, overdue: open.filter(i => i.due && +i.due <= now).length, next };
}
// ---- v128: the Reminders calendar (a week strip that opens into a month) ----
// the start of a day, and of the day after (local time, so summer-time days are 23 or 25 hours)
export const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
// the first day of the week holding t (first: 0 = Sunday, 1 = Monday, 6 = Saturday)
export function weekStart(t, first){ const d = new Date(dayStart(t)); d.setDate(d.getDate() - ((d.getDay() - first + 7) % 7)); return d.getTime(); }
// when a reminder rings on the day starting at ds, or null. Reminders that come back every day or more
// show on each of those days; ones that come back within a day show on their own day only.
export function remindAt(it, ds){
  if (!it || !it.due) return null;
  const due = +it.due, de = addDays(ds, 1) - 1;
  if (due >= ds && due <= de) return due;
  // v132: a reminder that comes back (every week, on chosen days…) shows on the days of its next rounds
  if (okRepeat(it.repeat) && due < ds){
    for (let t = +(it.roundAt || due), g = 0; t <= de && g < 800; g++){
      if (t >= ds) return t;
      t = nextStart(t, it.repeat, t);
    }
    return null;
  }
  if (!it.every || it.every < 1440 || due > de) return null;
  const step = it.every * 60000, at = due + Math.ceil((ds - due) / step) * step;
  return at <= de ? at : null;
}
// the open reminders of one day, soonest first; up to today, missed ones are left out (they are pinned on top)
export function remindersOn(items, ds, now){
  return items.filter(i => !i.done).map(it => ({ it, at: remindAt(it, ds) }))
    .filter(x => x.at !== null && !(+x.it.due <= now && ds <= now))
    .sort((a, b) => a.at - b.at || String(a.it.name).localeCompare(String(b.it.name)));
}
// the days (dayKey) from ds, n days on, that have an open reminder
export function reminderDays(items, ds, n){
  const out = new Set(), open = items.filter(i => !i.done && i.due);
  for (let k = 0, d = ds; k < n; k++, d = addDays(d, 1)) if (open.some(i => remindAt(i, d) !== null)) out.add(dayKey(d));
  return out;
}
// 120 -> {n:2, unit:'hour'}; the largest unit that divides it exactly
export function everyParts(min){
  for (const [unit, size] of Object.entries(EVERY_UNITS)) if (min % size === 0) return { n: min / size, unit };
  return { n: min, unit: 'min' };
}

// ---- repeating items: ticked, they wait, then come back on their own ----
export const REPEATS = ['day', 'week', '2weeks', 'month'];
// or chosen days of the week: "days:0,3" (0 = Sunday … 6 = Saturday), each day once, smallest first
export function repeatDays(r){
  if (typeof r!=='string' || !/^days:[0-6](,[0-6]){0,6}$/.test(r)) return null;
  const d = r.slice(5).split(',').map(Number);
  return d.every((x,i)=>i===0 || x>d[i-1]) ? d : null;
}
export const daysRepeat = days => { const d=[...new Set(days.map(Number).filter(x=>x>=0 && x<=6))].sort((a,b)=>a-b); return d.length ? 'days:'+d.join(',') : ''; };
export const okRepeat = r => REPEATS.includes(r) || !!repeatDays(r);
// the start of the day a repeating item ticked at doneAt comes back (local time)
export function repeatDue(doneAt, repeat){
  const d = new Date(doneAt); d.setHours(0,0,0,0);
  const days = repeatDays(repeat);
  if (days){ do d.setDate(d.getDate()+1); while (!days.includes(d.getDay())); }
  else if (repeat==='day') d.setDate(d.getDate()+1);
  else if (repeat==='week') d.setDate(d.getDate()+7);
  else if (repeat==='2weeks') d.setDate(d.getDate()+14);
  else if (repeat==='month'){ const day=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth()+1, 0).getDate())); }
  else return null;
  return d.getTime();
}
// v132: when a reminder that comes back starts its next round: the first start after "from" later than now
// (the server does the same, Push/Reminders.cs NextStart)
export function nextStart(from, repeat, now){
  const first = new Date(from), days = repeatDays(repeat); let t = new Date(from);
  if (!days && !REPEATS.includes(repeat)) return null;
  for (let g = 0; g < 5000; g++){
    if (days){ do t.setDate(t.getDate()+1); while (!days.includes(t.getDay())); }
    else if (repeat==='day') t.setDate(t.getDate()+1);
    else if (repeat==='week') t.setDate(t.getDate()+7);
    else if (repeat==='2weeks') t.setDate(t.getDate()+14);
    else { const m = new Date(t.getFullYear(), t.getMonth()+1, 1, first.getHours(), first.getMinutes(), first.getSeconds()); m.setDate(Math.min(first.getDate(), new Date(m.getFullYear(), m.getMonth()+1, 0).getDate())); t = m; }
    if (t.getTime() > now) break;
  }
  return t.getTime();
}
// the next round of a reminder that comes back: its new due, from and until (moved along by the same amount)
export function nextRound(it, now){
  if (!okRepeat(it.repeat) || !it.due) return null;
  const from = +(it.roundAt || it.due), next = nextStart(from, it.repeat, now);
  return { due: next, roundAt: next, ...(it.until ? { until: +it.until + (next - from) } : {}) };
}
// a ticked repeating item waiting to come back
export const repeatWaiting = (it, now) => !!(it.done && it.repeat && it.doneAt && okRepeat(it.repeat) && now < repeatDue(it.doneAt, it.repeat));
// a ticked repeating item whose day has come
export const repeatIsDue = (it, now) => !!(it.done && it.repeat && it.doneAt && okRepeat(it.repeat) && now >= repeatDue(it.doneAt, it.repeat));

// an item with the same name that is not ticked yet (adding it again raises its quantity)
export const findOpenDuplicate = (items, name, unit) => [...items].find(i=>!i.done && i.name.toLowerCase()===name.toLowerCase() && (unit===undefined || (i.unit||'')===(unit||'')));

// ---- guessing the section of an item ----
// Arabic: match a word that starts with the keyword, with or without "ال" (or "وال", "بال", "لال").
// The word is also tried as typed, so a word that itself starts with those letters ("بالونات") still matches.
function arMatch(w, table){
  const words = w.split(/\s+/).flatMap(x=>[x, x.replace(/^(و|ب|ل)?ال/, '')]);
  for (const [cat, list] of Object.entries(table)){
    for (const k of list.split(' ')) if (k && words.some(x=>x.startsWith(k.replace(/^ال/,'')))) return cat;
  }
  return null;
}
function enMatch(w, table){
  for (const [cat, list] of Object.entries(table)){
    for (const k of list.split(' ')) if (k && new RegExp('\\b'+k).test(w)) return cat;
  }
  return null;
}
export function guessShopCat(name){
  const w = name.toLowerCase();
  return enMatch(w, KEYWORDS) || arMatch(w, AR_KEYWORDS) || 'other';
}
export function guessTypeCat(name, T){
  const w = name.toLowerCase(), kw=T.kw||{};
  return enMatch(w, kw.en||{}) || arMatch(w, kw.ar||{}) || 'other';
}
export const guessCat = (name, type) => (type && type!=='shopping' && TYPES[type]) ? guessTypeCat(name, TYPES[type]) : guessShopCat(name);

// ---- sorting ----
export const byName = lang => (a,b) => a.name.localeCompare(b.name, lang);
// items to do, grouped by section in the section order; unknown sections go to 'other'
export function groupBySection(todo, cats, lang){
  const known = new Set(cats.map(c=>c.id));
  return cats.map(c=>({cat:c, items: todo.filter(i=>(known.has(i.cat)?i.cat:'other')===c.id).sort(byName(lang))})).filter(g=>g.items.length);
}
// lists: oldest first, then by name
export const sortLists = (lists, lang) => lists.slice().sort((a,b)=>a.createdAt-b.createdAt || a.name.localeCompare(b.name, lang));
// my own lists on the sharing page: the main list first, then oldest first
export const sortMyLists = lists => lists.slice().sort((a,b)=>(a.id==='main'?-1:b.id==='main'?1:(a.createdAt||0)-(b.createdAt||0)));
// history: newest day first, items in a day in the order they were ticked
export function sortTrips(trips){
  return trips.map(t=>({...t, items:t.items.slice().sort((a,b)=>a.at-b.at)})).filter(t=>t.items.length).sort((a,b)=>b.at-a.at);
}

// ---- recently used items ("Add again"): newest first, no repeats, at most 30 ----
export function mergeRecent(recent, added){
  for (const it of added){
    const k = it.name.toLowerCase();
    recent = recent.filter(r=>r.name.toLowerCase()!==k);
    recent.unshift({name:it.name, cat:it.cat});
  }
  return recent.slice(0,30);
}

// ---- sharing: what may this person do on a list? ----
// sharedWithMe: [{uid, name, lists:{listId:'edit'|'view'}}] (what others shared with me)
export function roleOn(sharedWithMe, me, owner, lid){
  if (!owner || owner===me) return 'owner';
  const p = sharedWithMe.find(x=>x.uid===owner);
  const r = p && p.lists ? p.lists[lid] : null;
  return r==='edit'||r==='view' ? r : 'none';
}
export const roleCanEdit = r => r==='owner' || r==='edit';
export const sharesWithMe = p => !!(p && p.lists && Object.keys(p.lists).length);
export const isEmail = s => /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(s);
// where a list lives in the data store ('main' is the original list)
export const listBase = (o, l) => 'ulists/'+o+'/' + (l && l!=='main' ? 'lists/'+l+'/' : '');

// ---- dates and search ----
export function dayKey(t){ const d=new Date(t); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
// search ignores case, Arabic diacritics and the common letter variants (أ/ا, ة/ه, ى/ي)
export const normQ = s => normDigits(String(s||'')).toLowerCase().replace(/[ً-ْـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').trim();
export const matches = (text, q) => { const n=normQ(text); return normQ(q).split(/\s+/).every(w=>n.includes(w)); };

// ---- notes (lists of type "notes") ----
// the title shown for a note: its title, or else the first line of its text
export const noteTitle = n => String((n && n.title) || '').trim() || String((n && n.body) || '').trim().split('\n')[0].trim().slice(0, 80);
// a one-line preview of the text under the title (the first line is the title when there's none)
export function noteSnippet(n){
  const body = String((n && n.body) || '').trim();
  const rest = String((n && n.title) || '').trim() ? body : body.split('\n').slice(1).join('\n');
  return rest.replace(/\s+/g, ' ').trim().slice(0, 140);
}
export const sortNotes = notes => notes.slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0) || String(a.id).localeCompare(String(b.id)));
export const noteMatches = (n, q) => !q || matches(String(n.title||'')+' '+String(n.body||''), q);
export const sortVersions = vs => vs.slice().sort((a,b)=>(b.n||0)-(a.n||0));

// what changed between two versions of a note, line by line: [{t:'same'|'add'|'del', s}]
// (longest common subsequence; very long notes fall back to "all removed, all added")
export function lineDiff(before, after){
  const a = String(before||'').split('\n'), b = String(after||'').split('\n');
  if (before == null || before === '') return after ? b.map(s=>({t:'add', s})) : [];
  if (a.length * b.length > 250000) return [...a.map(s=>({t:'del', s})), ...b.map(s=>({t:'add', s}))];
  const m = a.length, n = b.length, L = Array.from({length:m+1}, ()=>new Uint32Array(n+1));
  for (let i=m-1; i>=0; i--) for (let j=n-1; j>=0; j--) L[i][j] = a[i]===b[j] ? L[i+1][j+1]+1 : Math.max(L[i+1][j], L[i][j+1]);
  const out = []; let i=0, j=0;
  while (i<m && j<n){
    if (a[i]===b[j]){ out.push({t:'same', s:a[i]}); i++; j++; }
    else if (L[i+1][j] >= L[i][j+1]) out.push({t:'del', s:a[i++]});
    else out.push({t:'add', s:b[j++]});
  }
  while (i<m) out.push({t:'del', s:a[i++]});
  while (j<n) out.push({t:'add', s:b[j++]});
  return out;
}

// names compared the way the server does (Actions.NameKey): ignoring case and extra spaces
export const nameKey = s => String(s||'').trim().split(/\s+/).join(' ').toLowerCase();

// ---- in-app notifications (notifications.js; the server writes them in server/Actions/Actions.Inbox.cs) ----
// the events worth showing, newest first
export const inboxEvents = d => (d && Array.isArray(d.events) ? d.events : [])
  .filter(e => e && typeof e.id === 'string' && typeof e.kind === 'string').sort((a, b) => (+b.at||0) - (+a.at||0));
export const inboxUnread = events => events.filter(e => !e.read).length;
// "Milk", "Milk and Eggs", "Milk, Eggs and Bread", "Milk, Eggs, Bread and 4 more" (n = how many in all)
export function inboxWhat(names, n, w){
  const ns = (names||[]).map(String).filter(Boolean).slice(0, 3), total = Math.max(+n||0, ns.length);
  if (!ns.length) return '';
  if (total > ns.length) return w.more.replace('{names}', ns.join(w.sep)).replace('{n}', total - ns.length);
  return ns.length === 1 ? ns[0] : ns.slice(0, -1).join(w.sep) + w.and + ns[ns.length-1];
}
// which events are new since the last look: unread, and either never seen or changed since (folded into)
export function inboxFresh(events, seen){
  return events.filter(e => !e.read && seen.get(e.id) !== (+e.at||0));
}

// ---- budgets (lists of type "budget"): entries of a name and an amount, added up against an optional limit ----
// an amount as typed: "12.5", "1,250", "12,50", "٣٥٫٧٥", "-20" (money back). null when it isn't a usable number.
export function parseAmount(raw){
  let s = normDigits(String(raw ?? '')).replace(/[٫]/g, '.').replace(/[٬\s]/g, '').replace(/[^\d.,+-]/g, '');
  if (!s) return null;
  // "1,250" / "1,250.50" use commas for thousands; a lone comma followed by 1-2 digits is a decimal comma ("12,5")
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
  else if (/^[+-]?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * 100) / 100;
  return Number.isFinite(v) && Math.abs(v) <= 1e9 ? v : null;
}
// v145: an amount box shows thousands commas while typing: "1250.5" → "1,250.5". decimal: the person just typed
// a comma as the decimal point (keypads that have "," for it), so it becomes "." instead of being dropped
export function groupAmount(raw, decimal = false){
  let s = normDigits(String(raw ?? '')).replace(/[٫]/g, '.').replace(/[٬\s]/g, '');
  const sign = /^[+-]/.test(s) ? s[0] : '';
  if (decimal && !s.includes('.')){ const i = s.lastIndexOf(','); if (i >= 0) s = s.slice(0, i) + '.' + s.slice(i + 1); }
  s = s.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  let int = dot < 0 ? s : s.slice(0, dot), dec = dot < 0 ? null : s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  int = int.replace(/^0+(?=\d)/, '');
  if (dec !== null && !int) int = '0';
  return sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dec !== null ? '.' + dec : '');
}
// a saved amount put back in a box: 1250.5 → "1,250.5"
export const amountIn = v => v === null || v === undefined || v === '' ? '' : groupAmount(String(v));
// "Coffee 12.5" or "12.5 coffee" typed in one box → {name, amount}; amount null when there's no number at either end
export function splitEntryText(raw){
  const s = normDigits(String(raw ?? '')).replace(/[٫]/g, '.').trim();
  if (!s) return null;
  let m = s.match(/^(.*\S)\s+([+-]?[\d.,]+)$/) || s.match(/^([+-]?[\d.,]+)\s+(\S.*)$/);
  if (m){
    const [a, b] = /^[+-]?[\d.,]+$/.test(m[2]) ? [m[1], m[2]] : [m[2], m[1]];
    const amount = parseAmount(b);
    if (amount !== null) return { name: a.trim(), amount };
  }
  return { name: s, amount: null };
}
// what the budget looks like: total of the counted entries (left-out ones are skipped), what's left of the limit (if there is one) and how full it is
export function budgetSummary(entries, limit){
  const cents = (entries || []).filter(spending).reduce((s, e) => s + Math.round((+e.amount || 0) * 100), 0);
  const total = cents / 100;
  const lim = +limit > 0 ? +limit : null;
  if (lim === null) return { total, limit: null, left: null, over: false, ratio: 0 };
  const left = Math.round(lim * 100 - cents) / 100;
  return { total, limit: lim, left, over: left < 0, ratio: Math.max(0, Math.min(1, total / lim)) };
}
// how much of a budget's limit is used: the percentage (rounded, can pass 100) and a level for the bar's colour:
// "ok" (green) while spending is on track for the month, "warn" (orange) when it runs ahead of it (see budgetPace),
// "high" (red) over the limit. No limit → null.
// v156: always the colour of the note under the bar. Before, the bar also turned orange at 70% and red at 90%, so late
// in the month an orange bar stood over a green "Your spending is on track".
export function budgetLevel(S, now = new Date(), period = budgetPeriod(null, [], now)){
  if (!S || S.limit === null || !(S.limit > 0)) return null;
  const pct = Math.max(0, Math.round(S.total * 100 / S.limit));
  return { pct, level: S.over ? 'high' : budgetPace(S, now, period)?.ahead ? 'warn' : 'ok' };
}
// v168: the month a budget counts for. "Start a new month" can come before the calendar's month is over (on the 26th,
// say, when the salary comes): the budget then counts for the next month, from that day until that month's end.
const monthNo = d => { const x = new Date(d); return x.getFullYear() * 12 + x.getMonth(); };
const monthKey = n => Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0');
const monthOf = key => /^\d{4}-(0[1-9]|1[0-2])$/.test(key || '') ? +key.slice(0, 4) * 12 + +key.slice(5) - 1 : null;
const lastDay = n => new Date(Math.floor(n / 12), n % 12 + 1, 0).getDate();
const clampMonth = (n, from) => Math.min(from + 1, Math.max(from, n));
// budgets closed before v168 didn't save which month came next: work it out from their past months. Closing in the
// last LATE_DAYS days of the month the budget was on starts the next one; earlier in the month it started again.
export const LATE_DAYS = 10;
function savedMonth(list, periods){
  const own = monthOf(list && list.month);
  if (own !== null){   // monthFrom is a day ("2026-12-26"), the same for everyone sharing the budget
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(list.monthFrom || '');
    return { month: own, since: d ? +new Date(+d[1], +d[2] - 1, +d[3]) : 0 };
  }
  let month = null, since = 0;
  for (const p of (periods || []).filter(p => p.period && p.at).sort((a, b) => a.at - b.at)){
    const closed = monthNo(p.at), was = Math.max(month ?? 0, monthNo(p.from || p.at));
    const late = new Date(p.at).getDate() > lastDay(closed) - LATE_DAYS;
    month = was < closed || late ? clampMonth(was + 1, closed) : closed; since = p.at;
  }
  return { month, since };
}
// the month the amounts in a budget belong to: the one saved, or the month of its first amount when that is later
function monthOn(list, periods, entries, now){
  const firstAt = Math.min(...(entries || []).map(e => +e.createdAt || +now), +now);
  return Math.max(savedMonth(list, periods).month ?? 0, monthNo(firstAt));
}
// → {month: 'YYYY-MM', first: its first day, days, gone, left, early, ended}: days = how many the budget runs, gone and
// left both count today; early = it started before its month did.
// v182: ended = the month is over and its amounts are still here. The budget stays on that month until a new one is
// started; it used to go on to the calendar's month by itself, so December's spending was counted against January.
export function budgetPeriod(list, periods, now = new Date(), entries = []){
  const cal = monthNo(now), saved = savedMonth(list, periods), on = monthOn(list, periods, entries, now);
  if (on < cal && entries.length){
    const days = lastDay(on);
    return { month: monthKey(on), first: new Date(Math.floor(on / 12), on % 12, 1), days, gone: days, left: 0, early: false, ended: true };
  }
  const month = Math.max(cal, saved.month ?? 0);
  const y = Math.floor(month / 12), m = month % 12, day = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const first = new Date(y, m, 1), since = new Date(saved.since), end = day(new Date(y, m + 1, 0)), today = day(new Date(now));
  const early = saved.month === month && saved.since > 0 && since < first;
  const start = Math.min(today, day(early ? since : first));
  return { month: monthKey(month), first, days: end - start + 1, gone: today - start + 1, left: end - today + 1, early, ended: false };
}
// "Start a new month": the months to choose from (this one and the next) and the one suggested, the month after the one
// the budget is on. The amounts say which that is when it was never saved, or when a month was skipped.
export function newMonthChoices(list, periods, entries, now = new Date()){
  const cal = monthNo(now);
  // resting (its last month was moved to History and nothing was added since): the calendar's month
  if (list && list.paused && !(entries || []).length) return { months: [monthKey(cal), monthKey(cal + 1)], suggested: monthKey(cal) };
  return { months: [monthKey(cal), monthKey(cal + 1)], suggested: monthKey(clampMonth(monthOn(list, periods, entries, now) + 1, cal)) };
}
// how a budget's spending compares with how far the month has gone (today counts as a day gone and a day left).
// normal = what spending evenly over the month would come to by the end of today; daily = what can still be spent
// each day left, today included. ahead = spending is at least BUDGET_PACE points (of the limit) ahead of normal,
// and not over the limit yet (that already shows in red). No limit, or a month that is over → null.
export const BUDGET_PACE = 10;
export function budgetPace(S, now = new Date(), period = budgetPeriod(null, [], now)){
  if (!S || S.limit === null || !(S.limit > 0) || period.ended) return null;
  const { days, gone, left } = period;
  const normal = Math.round(S.limit * gone / days * 100) / 100;
  const spentPct = Math.round(S.total * 100 / S.limit), normalPct = Math.round(gone * 100 / days);
  const daily = Math.max(0, Math.floor(Math.max(0, S.left) * 100 / left) / 100);
  const ahead = !S.over && S.total * 100 / S.limit - gone * 100 / days >= BUDGET_PACE;
  return { days, left, normal, normalPct, spentPct, daily, ahead };
}
// entries newest first (by when they were added)
export const sortEntries = es => es.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || String(a.name).localeCompare(String(b.name)));
// 1250 → "1,250", 12.5 → "12.50", with an optional currency after it ("12.50 SAR")
export function fmtAmount(v, locale, currency){
  const n = +v || 0, whole = Math.round(n * 100) % 100 === 0;
  const s = new Intl.NumberFormat(locale || 'en', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  return currency ? s + ' ' + currency : s;
}

// ---- weight tracker: dated weigh-ins against a starting weight and an optional goal (lose or gain) ----
export const WEIGHT_MIN = 1, WEIGHT_MAX = 1500;
// a weight as typed ("82.4", "82,4", "٨٢٫٤"), kept to 1 decimal place; null when it isn't a sensible weight
export function parseWeight(raw){
  const v = parseAmount(raw);
  if (v === null || v < WEIGHT_MIN || v > WEIGHT_MAX) return null;
  return Math.round(v * 10) / 10;
}
// "82.4 after the gym" or "after the gym 82.4" (or just "82.4") typed in one box → {weight, note}; null without a weight
export function splitWeighIn(raw){
  const s = normDigits(String(raw ?? '')).replace(/[٫]/g, '.').trim();
  if (!s) return null;
  const w = parseWeight(s); if (w !== null && /^[\d.,\s]+$/.test(s)) return { weight: w, note: '' };
  const sp = splitEntryText(s);
  if (!sp || sp.amount === null) return null;
  const weight = parseWeight(String(sp.amount));
  return weight === null ? null : { weight, note: sp.name.slice(0, 120) };
}
// weigh-ins oldest first: by their day ("2026-12-10"), then by when they were added
export const sortWeighIns = ws => (ws || []).filter(w => +w.weight > 0).slice()
  .sort((a, b) => String(a.day || '').localeCompare(String(b.day || '')) || (a.createdAt || 0) - (b.createdAt || 0));
const r1 = v => Math.round(v * 10) / 10;
// where a weight tracker stands. start: the starting weight (the first weigh-in when none was set); goal: optional.
// lose = the goal is below the start. moved = how far it has moved toward the goal since the start (negative: away);
// change = since the weigh-in before the last one; pct = share of the way to the goal (0-100); reached = at or past the goal.
export function weightSummary(weighIns, start, goal, aim){
  const ws = sortWeighIns(weighIns);
  const first = ws.length ? +ws[0].weight : null;
  const st = +start > 0 ? +start : first;
  const g = +goal > 0 ? +goal : null;
  const current = ws.length ? +ws[ws.length - 1].weight : st;
  const prev = ws.length > 1 ? +ws[ws.length - 2].weight : (ws.length && +start > 0 ? +start : null);
  // aim: 'lose' or 'gain' as chosen; older trackers without one go by the goal (below the start = losing)
  const lose = aim === 'gain' ? false : aim === 'lose' ? true : (g !== null && st !== null ? g < st : true);
  const dir = lose ? -1 : 1;
  const change = current !== null && prev !== null ? r1(current - prev) : null;
  const total = current !== null && st !== null ? r1(current - st) : null;
  const moved = total === null ? null : r1(total * dir);
  let toGo = null, pct = null, reached = false;
  if (g !== null && current !== null && st !== null){
    toGo = r1(Math.max(0, (g - current) * dir));
    reached = (current - g) * dir >= 0;
    const span = Math.abs(g - st);
    pct = reached ? 100 : span > 0 ? Math.max(0, Math.min(100, Math.round(moved * 100 / span))) : 100;
  }
  return { count: ws.length, weighIns: ws, start: st, goal: g, current, change, total, moved, toGo, pct, reached, lose,
    lowest: ws.length ? Math.min(...ws.map(w => +w.weight)) : null, highest: ws.length ? Math.max(...ws.map(w => +w.weight)) : null };
}
// a change toward the goal is good news (down when losing, up when gaining); no change is neither
export const weightGood = (change, lose) => change === null || change === 0 ? null : (change < 0) === !!lose;
// 82.4 → "82.4", 82 → "82" (with the unit after it when given)
export function fmtWeight(v, locale, unit){
  const s = new Intl.NumberFormat(locale || 'en', { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(+v || 0);
  return unit ? s + ' ' + unit : s;
}
// a weigh-in far from the latest one (or the start) is probably a typing slip: more than BIG_CHANGE (20%) away
export const BIG_CHANGE = 0.2;
export function weightJump(weight, weighIns, start){
  const ws = sortWeighIns(weighIns), ref = ws.length ? +ws[ws.length - 1].weight : (+start > 0 ? +start : null);
  return ref !== null && Math.abs(weight - ref) / ref > BIG_CHANGE ? ref : null;
}
// a goal must be on the chosen side of the start: below it to lose, above it to gain
export const goalFits = (start, goal, aim) => !(+start > 0 && +goal > 0) || (aim === 'gain' ? +goal > +start : +goal < +start);

// ---- collect money (lists of type "collect"): who gives how much, how (cash or a bank transfer) and whether it came ----
// Each entry is a person: name, amount, method ('cash' | 'bank' | 'other'), bank (the payer's bank for a transfer),
// toBank (my bank that received it)
// and paid (false = still to come). The list can have a goal (the total to collect) and an amount asked of each person.
export const COLLECT_METHODS = ['cash', 'bank', 'other'];
// the banks licensed in Saudi Arabia (local and digital), offered in a drop-down; a picked bank is stored by its English
// name and shown in the reader's language. k = other ways people write it, so older typed names count as the same bank.
export const SA_BANKS = [
  { en: 'Al Rajhi Bank', ar: 'مصرف الراجحي', k: ['al rajhi', 'alrajhi', 'rajhi', 'الراجحي', 'بنك الراجحي'] },
  { en: 'Saudi National Bank (SNB)', ar: 'البنك الأهلي السعودي', k: ['snb', 'saudi national bank', 'ncb', 'alahli', 'al ahli', 'الأهلي', 'الاهلي', 'البنك الأهلي'] },
  { en: 'Riyad Bank', ar: 'بنك الرياض', k: ['riyad', 'riyadh bank', 'الرياض'] },
  { en: 'Saudi Awwal Bank (SAB)', ar: 'البنك السعودي الأول (ساب)', k: ['sab', 'sabb', 'saudi awwal bank', 'ساب', 'البنك السعودي الأول'] },
  { en: 'Banque Saudi Fransi', ar: 'البنك السعودي الفرنسي', k: ['bsf', 'saudi fransi', 'fransi', 'الفرنسي', 'السعودي الفرنسي'] },
  { en: 'Arab National Bank', ar: 'البنك العربي الوطني', k: ['anb', 'arab national', 'العربي', 'العربي الوطني'] },
  { en: 'Alinma Bank', ar: 'مصرف الإنماء', k: ['alinma', 'inma', 'الإنماء', 'الانماء', 'بنك الإنماء'] },
  { en: 'Bank Albilad', ar: 'بنك البلاد', k: ['albilad', 'al bilad', 'bilad', 'albelad', 'al belad', 'belad', 'البلاد'] },
  { en: 'Bank AlJazira', ar: 'بنك الجزيرة', k: ['aljazira', 'al jazira', 'jazira', 'الجزيرة'] },
  { en: 'Saudi Investment Bank', ar: 'البنك السعودي للاستثمار', k: ['saib', 'saudi investment', 'السعودي للاستثمار'] },
  { en: 'Gulf International Bank (GIB)', ar: 'بنك الخليج الدولي', k: ['gib', 'gulf international bank', 'meem', 'ميم', 'الخليج الدولي'] },
  { en: 'STC Bank', ar: 'بنك إس تي سي', k: ['stc', 'stc pay', 'stc bank', 'إس تي سي', 'اس تي سي'] },
  { en: 'D360 Bank', ar: 'بنك دال 360', k: ['d360', 'd 360', 'دال 360', 'دال ٣٦٠'] },
  { en: 'Vision Bank', ar: 'بنك فيجن', k: ['vision', 'vision bank', 'فيجن', 'فيجن بنك'] },
];
const bankNorm = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
// the bank on the list that a name means (its English name, Arabic name or a common short form), or null
export function findBank(name){
  const n = bankNorm(name); if (!n) return null;
  return SA_BANKS.find(b => bankNorm(b.en) === n || bankNorm(b.ar) === n || b.k.includes(n)) || null;
}
// a bank's name for the reader: a bank on the list in their language, anything else as it was typed
export const bankName = (name, lang) => { const b = findBank(name); return b ? (lang === 'ar' ? b.ar : b.en) : String(name || '').trim(); };
export const collectMethod = e => COLLECT_METHODS.includes(e && e.method) ? e.method : 'cash';
export const collectPaid = e => !(e && e.paid === false);
const r2 = v => Math.round(v * 100) / 100;
export function collectSummary(entries, goal){
  const es = entries || [];
  const paid = es.filter(collectPaid), waiting = es.filter(e => !collectPaid(e));
  const collected = r2(paid.reduce((s, e) => s + (+e.amount || 0), 0));
  const pending = r2(waiting.reduce((s, e) => s + (+e.amount || 0), 0));
  const g = +goal > 0 ? +goal : null;
  // what came in, by where: cash, each of my banks by its name (the same bank typed differently counts once), and other ways
  const ways = new Map();
  // a bank is named as it was first written
  for (const e of paid.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))){
    // a transfer counts under the bank it came INTO (one of mine); one without it under plain "Bank transfer"
    const m = collectMethod(e), bank = m === 'bank' ? String(e.toBank || '').trim() : '';
    const known = findBank(bank), key = m + ':' + (known ? known.en : bank.toLowerCase().replace(/\s+/g, ' '));
    const w = ways.get(key) || { method: m, bank: known ? known.en : bank, amount: 0, count: 0 };
    w.amount = r2(w.amount + (+e.amount || 0)); w.count++; ways.set(key, w);
  }
  const order = { cash: 0, bank: 1, other: 2 };
  const byMethod = [...ways.values()].sort((a, b) => order[a.method] - order[b.method] || b.amount - a.amount || a.bank.localeCompare(b.bank));
  return {
    count: es.length, paidCount: paid.length, waitCount: waiting.length, collected, pending,
    total: r2(collected + pending), goal: g,
    left: g === null ? null : r2(Math.max(0, g - collected)),
    pct: g === null ? null : Math.max(0, Math.min(100, Math.round(collected * 100 / g))),
    reached: g !== null && collected >= g, byMethod,
  };
}
// the banks already used in this list, most used first (offered as chips): field 'bank' = payers' banks, 'toBank' = mine
export function collectBanks(entries, field = 'bank'){
  const n = new Map();
  for (const e of entries || []){
    const t = String((e && e.method === 'bank' && e[field]) || '').trim(); if (!t) continue;
    const known = findBank(t), b = known ? known.en : t;
    const k = b.toLowerCase(); const x = n.get(k) || { name: b, n: 0 }; x.n++; n.set(k, x);
  }
  return [...n.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map(x => x.name);
}
// still to come first (oldest asked first), then what came in (newest first)
export const sortCollect = es => [
  ...es.filter(e => !collectPaid(e)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)),
  ...es.filter(collectPaid).sort((a, b) => (b.paidAt || b.createdAt || 0) - (a.paidAt || a.createdAt || 0)),
];

// ---- savings circle (lists of type "circle", also called a ROSCA or جمعية) ----
// Everyone pays the same amount (list.each) every round, and each round one member receives the whole pot, until
// everybody has had a turn: as many rounds as members. A member has a turn (their place in the order), pays
// ({round number: when they paid}) and gotAt (when they received the pot). The list keeps startDay (the first round's
// day), every (week | 2weeks | month) and startedAt, once the circle has started and its members are fixed.
export const CIRCLE_EVERY = ['month', '2weeks', 'week'];
export const CIRCLE_MIN = 2, CIRCLE_MAX = 60;
export const sortCircle = ms => [...(ms || [])].sort((a, b) => (+a.turn || 0) - (+b.turn || 0) || (+a.createdAt || 0) - (+b.createdAt || 0));
export const circlePaid = (m, round) => !!(m && m.pays && m.pays[round]);
// the day of a round (1 = the first), as local midnight; a month without that day uses its last one (31 Jan → 28 Feb → 31 Mar)
export function circleDate(startDay, every, round){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDay || ''); if (!m) return null;
  const y = +m[1], mo = +m[2] - 1, d = +m[3], n = round - 1;
  if (every === 'week' || every === '2weeks') return new Date(y, mo, d + n * (every === 'week' ? 7 : 14)).getTime();
  const last = new Date(y, mo + n + 1, 0).getDate();
  return new Date(y, mo + n, Math.min(d, last)).getTime();
}
export function circleSummary(members, list){
  // someone who left before their turn is out of the order; after receiving the pot they stay, and still owe every round
  const l = list || {}, isOut = m => !!m.leftAt && !m.gotAt, order = sortCircle(members).filter(m => !isOut(m)), n = order.length, each = +l.each || 0;
  // someone who left after receiving, and has paid all the rest straight to the others, is not part of the pots handed over
  // after that: each is one share less. Rounds of people who joined later don't undo it.
  const settledAt = new Map(order.filter(m => m.leftAt).map(m => {
    const paid = Object.values(m.pays || {}).map(Number).filter(Boolean), at = Math.max(+m.leftAt, ...paid);
    return [m.id, paid.length >= order.filter(x => !(x.joined && +x.createdAt > at)).length ? at : Infinity];
  }));
  const rounds = order.map((who, i) => {
    const round = i + 1, given = +who.gotAt || 0;
    const settled = order.filter(m => m.leftAt && circlePaid(m, round) && (given || Infinity) > settledAt.get(m.id));
    const people = order.filter(m => !settled.includes(m)), waiting = people.filter(m => !circlePaid(m, round)), k = people.length;
    return { round, who, date: circleDate(l.startDay, l.every, round), given, people, settled, pot: r2(each * k), paidCount: k - waiting.length, waiting, collected: r2(each * (k - waiting.length)) };
  });
  const open = rounds.findIndex(r => !r.given), given = rounds.filter(r => r.given).length;
  // payments still missing from rounds that are over
  const late = rounds.filter(r => r.given && r.waiting.length).flatMap(r => r.waiting.map(who => ({ round: r.round, who })));
  const left = sortCircle(members).filter(m => m.leftAt).map(who => {
    if (!isOut(who)){ const owes = rounds.filter(r => !circlePaid(who, r.round)).length; return { who, out: false, owes, amount: r2(each * owes) }; }
    const back = Object.entries(who.owed || {}).map(([from, k]) => ({ from, who: order.find(m => m.id === from) || null, amount: r2(each * k), at: +(who.back || {})[from] || 0 }));
    return { who, out: true, back, amount: r2(back.reduce((s, x) => s + x.amount, 0)), settled: back.every(x => x.at), canReturn: !back.some(x => x.at) && +who.leftGot === given };
  });
  // whoever joined after the start pays the earlier rounds too, to the people who received them
  const joined = order.filter(m => m.joined > 1).map(who => {
    const dues = rounds.filter(r => r.round < who.joined).map(r => ({ round: r.round, to: r.who, at: circlePaid(who, r.round) ? +who.pays[r.round] : 0 }));
    return { who, dues, owes: r2(each * dues.filter(d => !d.at).length) };
  });
  const settled = order.filter(m => settledAt.get(m.id) < Infinity).length;
  return { n, each, pot: r2(each * n), settled, rounds, order, left, joined, given, now: open < 0 ? null : open + 1, done: n > 0 && open < 0, late,
    started: !!l.startedAt, untouched: order.every(m => !m.gotAt && !Object.keys(m.pays || {}).length) };
}
// What happens when a member drops out (the server does the same, Actions.Circle.cs).
// Before their turn: one round less, and everyone who received a pot they paid into gives that payment back; payments
// for rounds still to come are in hand ("pot"). It comes out even: each receiver got one share more than they will now pay.
// Someone who already paid the last round, which goes, has given it back with that. After receiving: they owe the rest.
export function leavePlan(members, id, list){
  const C = circleSummary(members, list), m = C.order.find(x => x.id === id); if (!m) return null;
  const paid = C.rounds.filter(r => circlePaid(m, r.round)).length;
  if (m.gotAt) return { got: true, paid: r2(C.each * paid), rounds: C.n - paid, rest: r2(C.each * (C.n - paid)) };
  const owed = {}, rest = C.order.filter(x => x !== m), ahead = rest.filter(x => circlePaid(x, C.n));
  for (const r of C.rounds) if (circlePaid(m, r.round)){ const k = r.given ? r.who.id : 'pot'; owed[k] = (owed[k] || 0) + 1; }
  return { got: false, paid: r2(C.each * paid), rounds: C.n - 1, pot: r2(C.each * (C.n - 1 - C.settled)), owed, from: rest.filter(x => owed[x.id]), inHand: r2(C.each * (owed.pot || 0)),
    ahead, blocked: ahead.some(x => !owed[x.id]) ? 'ahead' : rest.length < 2 && rest.some(x => !x.gotAt) ? 'alone' : '', rest, turn: C.order.indexOf(m) + 1, given: C.given };
}
// a member moved to another turn: the others close up. Those who already received the pot keep their places.
export function moveTurn(members, id, to){
  const order = sortCircle(members), at = order.findIndex(m => m.id === id), dest = to - 1;
  if (at < 0 || dest < 0 || dest >= order.length || order[at].gotAt || order[dest].gotAt) return order.map(m => m.id);
  const free = order.filter(m => !m.gotAt), slots = order.map((m, i) => m.gotAt ? -1 : i).filter(i => i >= 0);
  const me = free.splice(free.indexOf(order[at]), 1)[0]; free.splice(slots.indexOf(dest), 0, me);
  const out = order.slice(); slots.forEach((s, k) => { out[s] = free[k]; });
  return out.map(m => m.id);
}
// drawing lots: every order is equally likely (rnd() is 0 up to 1)
export function drawLots(ids, rnd = Math.random){
  const a = ids.slice();
  for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---- contacts (lists of type "contacts", v171) ----
// Each entry: a name, and optionally job, company, phone (mobile), phone2 (another number), email, web, address and note
// (the server keeps the same lengths, Actions.Contacts.cs). The business card is the item's photo (front) and photoBack.
export const CONTACT_FIELDS = { job: 80, company: 80, phone: 40, phone2: 40, email: 120, web: 200, address: 200, note: 300 };
export const sortContacts = (cs, lang) => [...(cs || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), lang) || (+a.createdAt || 0) - (+b.createdAt || 0));
const westernDigits = s => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
// "+966 55 123 4567" and "٠٥٥ ١٢٣ ٤٥٦٧" as they are dialled: digits, with + only in front
export const dialNumber = s => { const v = westernDigits(s).replace(/[^\d+*#]/g, ''); return (v[0] === '+' ? '+' : '') + v.replace(/\+/g, ''); };
// WhatsApp needs the country code: +…, 00…, or a Saudi mobile written the local way (05…); '' when there is none
export function whatsappNumber(s){
  const d = dialNumber(s), n = d.replace(/\D/g, '');
  if (n.length < 8 || /[*#]/.test(d)) return '';
  if (d[0] === '+') return n;
  if (n.startsWith('00')) return n.slice(2);
  if (/^05\d{8}$/.test(n)) return '966' + n.slice(1);
  return /^9665\d{8}$/.test(n) ? n : '';
}
// a website as typed ("example.com") as a link; only http and https addresses become one
export function webLink(s){
  const v = String(s || '').trim(); if (!v || /\s/.test(v)) return '';
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) && !/^[^/:]+:\d+(\/|$)/.test(v) ? v : 'https://' + v);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : '';
  } catch (e) { return ''; }
}
// labels on a contact (v181): up to 10 short names, each once however it is written (the server cleans them the same way)
export const LABELS_MAX = 10, LABEL_LENGTH = 40;
export function cleanLabels(labels){
  const seen = new Set(), out = [];
  for (const x of Array.isArray(labels) ? labels : []){
    const s = String(x ?? '').trim().split(/\s+/).join(' ').slice(0, LABEL_LENGTH).trim(), k = nameKey(s);
    if (s && !seen.has(k) && out.length < LABELS_MAX){ seen.add(k); out.push(s); }
  }
  return out;
}
// Contacts used to be kept in named groups. The group's name counts as a label for those in it, until their labels are changed.
// A list that is only called "Contacts" (or "Contacts 2") says nothing about them. plain: the names that mean "Contacts"
export const isPlainBook = (name, plain) => plain.some(p => nameKey(p) === nameKey(name).replace(/ \d+$/, ''));
export const labelsOf = (c, book, plain) => c.labels || (book && book.name && !isPlainBook(book.name, plain) ? cleanLabels([book.name]) : []);
export function allLabels(contacts, lang){
  const by = new Map();
  for (const c of contacts) for (const x of c.labels || []) if (!by.has(nameKey(x))) by.set(nameKey(x), x);
  return [...by.values()].sort((a, b) => a.localeCompare(b, lang));
}
export const hasLabel = (c, label) => (c.labels || []).some(x => nameKey(x) === nameKey(label));
export const sameLabels = (a, b) => a.length === b.length && a.every(x => b.includes(x));
// does a contact match a search: any of its words, or part of a number however either is spaced
export const contactText = c => [c.name, ...Object.keys(CONTACT_FIELDS).map(k => c[k]), ...(c.labels || [])].filter(Boolean).join(' ');
export function contactMatches(c, q){
  if (matches(contactText(c), q)) return true;
  const w = westernDigits(q);
  if (!/^[\d\s+().-]+$/.test(w)) return false;
  // 055… finds +966 55… too
  const d = w.replace(/\D/g, '').replace(/^0+/, '');
  return d.length >= 3 && [c.phone, c.phone2].some(p => westernDigits(p).replace(/\D/g, '').includes(d));
}
// a contact as a vCard, the file phones add to their own contacts
export function vCard(c){
  const x = s => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const words = String(c.name || '').trim().split(/\s+/), last = words.length > 1 ? words.pop() : '';
  const l = ['BEGIN:VCARD', 'VERSION:3.0', `N:${x(last)};${x(words.join(' '))};;;`, 'FN:' + x(String(c.name || '').trim())];
  if (c.company) l.push('ORG:' + x(c.company));
  if (c.job) l.push('TITLE:' + x(c.job));
  if (c.phone) l.push('TEL;TYPE=CELL:' + dialNumber(c.phone));
  if (c.phone2) l.push('TEL;TYPE=WORK:' + dialNumber(c.phone2));
  if (c.email) l.push('EMAIL;TYPE=INTERNET:' + x(c.email));
  if (webLink(c.web)) l.push('URL:' + webLink(c.web));
  if (c.address) l.push('ADR;TYPE=WORK:;;' + x(c.address) + ';;;;');
  if (c.note) l.push('NOTE:' + x(c.note));
  return l.concat('END:VCARD', '').join('\r\n');
}
