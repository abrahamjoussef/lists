// Tests for the pure logic in list-logic.js. Run with: npm test
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseItemText, findOpenDuplicate, fmtQty, itemText, qtyStep, parseRecipe, spendByCat, splitBudget, isPayment, spending, repeatDue, repeatWaiting, repeatIsDue, repeatDays, daysRepeat, okRepeat, nextStart, nextRound, remindAt, guessCat, guessShopCat, guessTypeCat,
  byName, groupBySection, sortLists, sortMyLists, sortTrips, mergeRecent,
  roleOn, roleCanEdit, sharesWithMe, isEmail, listBase, dayKey, normQ, matches, CATS,
  noteTitle, noteSnippet, sortNotes, noteMatches, sortVersions, lineDiff, nameKey,
  inboxEvents, inboxUnread, inboxWhat, inboxFresh,
  parseAmount, splitEntryText, budgetSummary, entryCat, counted, BUDGET_COLORS, budgetLevel, budgetPeriod, newMonthChoices, budgetPace, sortEntries, fmtAmount, groupAmount, amountIn,
} from '../scripts/list-logic.js';
import { TYPES } from '../scripts/list-types.js';

describe('units: "2 kg rice"', () => {
  test('a unit before or after the name', () => {
    assert.deepEqual(parseItemText('2 kg rice'), {name:'Rice', qty:2, unit:'kg', note:''});
    assert.deepEqual(parseItemText('2kg rice'), {name:'Rice', qty:2, unit:'kg', note:''});
    assert.deepEqual(parseItemText('rice 2kg'), {name:'Rice', qty:2, unit:'kg', note:''});
    assert.deepEqual(parseItemText('milk 1.5 L'), {name:'Milk', qty:1.5, unit:'l', note:''});
    assert.deepEqual(parseItemText('rice 1,5 kg'), {name:'Rice', qty:1.5, unit:'kg', note:''});
  });
  test('word forms and "of"', () => {
    assert.deepEqual(parseItemText('2 bottles of water'), {name:'Water', qty:2, unit:'bottle', note:''});
    assert.deepEqual(parseItemText('500 grams cheese - feta'), {name:'Cheese', qty:500, unit:'g', note:'feta'});
  });
  test('Arabic units and digits', () => {
    assert.deepEqual(parseItemText('٢ كيلو رز'), {name:'رز', qty:2, unit:'kg', note:''});
    assert.deepEqual(parseItemText('حليب ١ لتر'), {name:'حليب', qty:1, unit:'l', note:''});
  });
  test('a word that only starts like a unit is the name', () => {
    assert.deepEqual(parseItemText('2 grapes'), {name:'Grapes', qty:2, unit:'', note:''});
    assert.deepEqual(parseItemText('3 lemons'), {name:'Lemons', qty:3, unit:'', note:''});
    assert.deepEqual(parseItemText('2 boxers'), {name:'Boxers', qty:2, unit:'', note:''});
  });
  test('showing the amount', () => {
    const label = (u,q) => u+(q!==1?'s':'');
    assert.equal(fmtQty({qty:2, unit:'kg'}, label, 'en'), '2 kgs');
    assert.equal(fmtQty({qty:1.5, unit:'l'}, label, 'en'), '1.5 ls');
    assert.equal(fmtQty({qty:3, unit:''}, label, 'en'), '×3');
    assert.equal(fmtQty({qty:1, unit:''}, label, 'en'), '');
  });
  test('typing an item back gives the same item', () => {
    for (const s of ['2 kg rice', '3 eggs', 'milk - full fat', '500 g cheese'])
      assert.deepEqual(parseItemText(itemText(parseItemText(s))), parseItemText(s));
  });
  test('+ and − steps', () => { assert.equal(qtyStep('g'), 100); assert.equal(qtyStep('kg'), 1); assert.equal(qtyStep(''), 1); });
  test('the same name with another unit is not a duplicate', () => {
    const items = [{name:'Rice', unit:'kg', done:false}];
    assert.ok(findOpenDuplicate(items, 'rice', 'kg'));
    assert.equal(findOpenDuplicate(items, 'rice', ''), undefined);
    assert.ok(findOpenDuplicate(items, 'rice'));
  });
});

describe('recipe → shopping items', () => {
  test('one item per ingredient line; kitchen measures go in the note, shop units become the amount', () => {
    const r = parseRecipe('Ingredients:\n- 2 cups flour\n- 200 g butter, softened\n- 3 eggs\n- 1/2 onion, chopped\n- Salt and pepper to taste\n\nMethod\n1. Mix 2 eggs');
    assert.deepEqual(r, [
      {name:'Flour', qty:1, unit:'', note:'2 cups'},
      {name:'Butter', qty:200, unit:'g', note:'softened'},
      {name:'Eggs', qty:3, unit:'', note:''},
      {name:'Onion', qty:1, unit:'', note:'chopped'},
      {name:'Salt and pepper', qty:1, unit:'', note:'to taste'},
    ]);
  });
  test('Arabic recipes, numbered lines and repeats', () => {
    const r = parseRecipe('المقادير:\n1. ٢ كوب أرز\n2. ملعقة كبيرة زيت\n3. ٥٠٠ غرام دجاج\n4. أرز\nالطريقة\nاطبخ');
    assert.deepEqual(r.map(x=>[x.name, x.qty, x.unit, x.note]), [['أرز',1,'','2 كوب'], ['زيت',1,'','ملعقة كبيرة'], ['دجاج',500,'g','']]);
  });
  test('the title before "Ingredients" is left out; an Arabic comma starts the note', () => {
    assert.deepEqual(parseRecipe('Pancakes\nServes 4\nIngredients\n2 eggs\nزبدة، مذابة').map(x=>[x.name, x.note]), [['Eggs',''], ['زبدة','مذابة']]);
  });
  test('a word that starts with a measure is a name', () => {
    assert.deepEqual(parseRecipe('cupcake liners').map(x=>x.name), ['Cupcake liners']);
  });
});

describe('budget categories and who paid', () => {
  test('spending per category, biggest first; money back and unknown categories handled', () => {
    assert.deepEqual(spendByCat([{amount:30,cat:'b_food'},{amount:10,cat:'b_fun'},{amount:-5,cat:'b_fun'},{amount:20,cat:'nope'}]),
      [{cat:'b_food',amount:30,pct:50},{cat:'other',amount:20,pct:33.3},{cat:'b_fun',amount:10,pct:16.7}]);
    assert.deepEqual(spendByCat([]), []);
  });
  test('a budget entry gets its category from its name, in English and Arabic', () => {
    assert.equal(guessCat('Groceries', 'budget'), 'b_food'); assert.equal(guessCat('Electricity bill', 'budget'), 'b_bills');
    assert.equal(guessCat('مقاضي', 'budget'), 'b_food'); assert.equal(guessCat('قهوة', 'budget'), 'b_coffee');
    assert.equal(guessCat('تذاكر السينما', 'budget'), 'b_fun'); assert.equal(guessCat('Something odd', 'budget'), 'other');
  });
  test('kids and school costs have their own category', () => {
    assert.equal(guessCat('Captin Amer ( Quraan + Swimming )', 'budget'), 'b_kids'); assert.equal(guessCat('School fees', 'budget'), 'b_kids');
    assert.equal(guessCat('دروس السباحة', 'budget'), 'b_kids'); assert.equal(guessCat('تحفيظ قرآن', 'split'), 'b_kids');
  });
  test('entries saved as "Other" before categories existed are counted under a guessed category; a chosen "Other" stays', () => {
    assert.equal(entryCat({name:'Coffee', cat:'other'}), 'b_coffee');
    assert.equal(entryCat({name:'Coffee'}), 'b_coffee');
    assert.equal(entryCat({name:'Coffee', cat:'other', catSet:true}), 'other');
    assert.equal(entryCat({name:'Coffee', cat:'b_fun'}), 'b_fun');
    assert.equal(entryCat({name:'Something odd', cat:'other'}), 'other');
    assert.deepEqual(spendByCat([{name:'Coffee',amount:20,cat:'other'},{name:'Captin Amer',amount:60,cat:'other'},{name:'Rent',amount:20,cat:'other',catSet:true}]),
      [{cat:'b_kids',amount:60,pct:60},{cat:'b_coffee',amount:20,pct:20},{cat:'other',amount:20,pct:20}]);
  });
  test('the new spending categories are guessed from the name, in English and Arabic', () => {
    const g = n => guessCat(n, 'budget');
    assert.equal(g('New shoes'), 'b_clothes'); assert.equal(g('عباية'), 'b_clothes');
    assert.equal(g('Haircut'), 'b_care'); assert.equal(g('صالون'), 'b_care');
    assert.equal(g('Hotel in Dubai'), 'b_travel'); assert.equal(g('رحلة العمرة'), 'b_travel'); assert.equal(g('Flight to Cairo'), 'b_travel');
    assert.equal(g('Birthday gift'), 'b_gifts'); assert.equal(g('هدية'), 'b_gifts');
    assert.equal(g('Netflix'), 'b_subs'); assert.equal(g('اشتراك شاهد'), 'b_subs');
    assert.equal(g('Books'), 'b_edu'); assert.equal(g('كتب'), 'b_edu');
    assert.equal(g('Zakat'), 'b_charity'); assert.equal(g('صدقة'), 'b_charity');
    assert.equal(g('Vet visit'), 'b_pets'); assert.equal(g('أكل قطط'), 'b_pets');
    assert.equal(g('Petrol'), 'b_fuel'); assert.equal(g('Cinema tickets'), 'b_fun'); assert.equal(g('Bus ticket'), 'b_transport'); assert.equal(g('Electricity bill'), 'b_bills');
    for (const c of TYPES.budget.cats) assert.ok(BUDGET_COLORS[c.id], c.id+' has a colour');
  });
  test('v146: twenty more categories, guessed from the name in English and Arabic', () => {
    const g = n => guessCat(n, 'budget');
    for (const [n, c] of [['Ballons','b_events'],['Youssef and Younis birthday Toys','b_events'],['زينة رمضان','b_events'],['Coffee','b_coffee'],['Starbucks','b_coffee'],
      ['Gas','b_fuel'],['بنزين','b_fuel'],['Careem','b_transport'],['Car wash','b_car'],['كفرات','b_car'],['Rent','b_rent'],['ايجار الشقة','b_rent'],['STC','b_phone'],['شحن رصيد','b_phone'],
      ['Laptop charger','b_tech'],['Gym','b_sport'],['Maid salary','b_helper'],['سائق','b_helper'],['Iqama fees','b_gov'],['مخالفة مرور','b_gov'],['Gold','b_savings'],['Tabby','b_loans'],['Credit card','b_loans'],
      ['Pocket money for mum','b_family'],['IKEA sofa','b_furniture'],['Laundry','b_laundry'],['مغسلة','b_laundry'],['Car insurance','b_car'],['تأمين طبي','b_insurance'],['Office rent','b_rent'],['Umrah','b_hajj'],
      ['Pens and paper','b_stationery'],['قرطاسية','b_stationery'],['مكتبة جرير','b_stationery'],['Nova water','b_water'],['غاز','b_water'],['Albaik','b_dining'],['Birthday gift','b_gifts'],['School fees','b_kids'],
      ['Olive oil','other'],['Finest dates','other']]) assert.equal(g(n), c, n);
    assert.equal(TYPES.budget.cats.length, 38);
  });
  test('amounts left out are not added up anywhere', () => {
    const E = [{name:'Rent',amount:300,cat:'b_home'},{name:'Coffee',amount:20,cat:'b_dining'},{name:'Car repair',amount:500,cat:'b_transport',excluded:true}];
    const S = budgetSummary(E, 1000);
    assert.equal(S.total, 320); assert.equal(S.left, 680);
    assert.deepEqual(spendByCat(E).map(p=>p.cat), ['b_home','b_dining']);
    assert.equal(counted(E[2]), false); assert.equal(counted(E[0]), true);
    const r = splitBudget([{amount:90,addedBy:'Ann'},{amount:60,addedBy:'Bob',excluded:true}], [{name:'Ann'},{name:'Bob'}]);
    assert.equal(r.total, 90); assert.deepEqual(r.moves, [{from:'Bob', to:'Ann', amount:45}]);
  });
  test('an equal share for each person and the fewest payments to settle', () => {
    const r = splitBudget([{amount:90,addedBy:'Ann'},{amount:30,addedBy:'Bob'},{amount:15,addedBy:'Ann',paidBy:'Bob'}], [{name:'Ann'},{name:'Bob'},{name:'Cy'}]);
    assert.equal(r.total, 135); assert.equal(r.share, 45);
    assert.deepEqual(r.rows.map(x=>[x.name,x.paid,x.balance]), [['Ann',90,45],['Bob',45,0],['Cy',0,-45]]);
    assert.deepEqual(r.moves, [{from:'Cy', to:'Ann', amount:45}]);
  });
  test('an expense split between only some people is shared by them alone', () => {
    // 90 for all three, 60 only for Ann and Bob: Ann 30+30, Bob 30+30, Cy 30
    const P = [{name:'Ann'},{name:'Bob'},{name:'Cy'}];
    const r = splitBudget([{amount:90,addedBy:'Ann'},{amount:60,addedBy:'Cy',forNames:['Ann','Bob']}], P);
    assert.equal(r.total, 150); assert.equal(r.custom, true);
    assert.deepEqual(r.rows.map(x=>[x.name,x.paid,x.share,x.balance]), [['Ann',90,60,30],['Bob',0,60,-60],['Cy',60,30,30]]);
    assert.deepEqual(r.moves, [{from:'Bob', to:'Ann', amount:30},{from:'Bob', to:'Cy', amount:30}]);
    // naming everyone is the same as no choice; a name that left is ignored
    const e = splitBudget([{amount:90,addedBy:'Ann',forNames:['Ann','Bob','Cy','Zed']}], P);
    assert.equal(e.custom, false); assert.deepEqual(e.rows.map(x=>x.share), [30,30,30]);
  });
  test('a payment between two people evens out balances but is not spending', () => {
    const P = [{name:'Ann'},{name:'Bob'}];
    const E = [{amount:100,addedBy:'Ann',cat:'b_food'},{name:'Bob paid Ann',amount:30,addedBy:'Ann',paidBy:'Bob',paidTo:'Ann',pay:true}];
    const r = splitBudget(E, P);
    assert.equal(r.total, 100); assert.equal(r.payments, true);
    assert.deepEqual(r.rows.map(x=>[x.name,x.sent,x.got,x.balance]), [['Ann',0,30,20],['Bob',30,0,-20]]);
    assert.deepEqual(r.moves, [{from:'Bob', to:'Ann', amount:20}]);
    assert.equal(isPayment(E[1]), true); assert.equal(spending(E[1]), false); assert.equal(spending(E[0]), true);
    assert.equal(budgetSummary(E, null).total, 100);
    assert.deepEqual(spendByCat(E).map(x=>[x.cat,x.amount]), [['b_food',100]]);
    // paid back in full: nothing left to settle
    assert.deepEqual(splitBudget([...E, {amount:20,pay:true,paidBy:'Bob',paidTo:'Ann'}], P).moves, []);
    // a payment left out of the totals doesn't count either
    assert.equal(splitBudget([E[0], {...E[1], excluded:true}], P).moves[0].amount, 50);
  });
});

describe('repeating items', () => {
  const at = new Date(2026, 0, 31, 15, 0).getTime();
  test('they come back at the start of the day after the period', () => {
    assert.equal(repeatDue(at, 'day'), new Date(2026, 1, 1).getTime());
    assert.equal(repeatDue(at, 'week'), new Date(2026, 1, 7).getTime());
    assert.equal(repeatDue(at, '2weeks'), new Date(2026, 1, 14).getTime());
    assert.equal(repeatDue(at, 'month'), new Date(2026, 1, 28).getTime());   // 31 Jan → 28 Feb
    assert.equal(repeatDue(at, ''), null);
  });
  test('waiting and due', () => {
    const it = {done:true, repeat:'week', doneAt:at};
    assert.ok(repeatWaiting(it, at + 864e5)); assert.ok(!repeatIsDue(it, at + 864e5));
    assert.ok(repeatIsDue(it, new Date(2026, 1, 7, 0, 1).getTime())); assert.ok(!repeatWaiting(it, new Date(2026, 1, 7, 0, 1).getTime()));
    assert.ok(!repeatIsDue({done:false, repeat:'week', doneAt:at}, at + 30*864e5));
    assert.ok(!repeatIsDue({done:true, repeat:'', doneAt:at}, at + 30*864e5));
  });
  test('on chosen days of the week: back on the next of those days', () => {
    // 31 Jan 2026 was a Saturday (6)
    assert.equal(repeatDue(at, 'days:0,3'), new Date(2026, 1, 1).getTime());   // Sunday 1 Feb
    assert.equal(repeatDue(at, 'days:3'), new Date(2026, 1, 4).getTime());     // Wednesday 4 Feb
    assert.equal(repeatDue(at, 'days:6'), new Date(2026, 1, 7).getTime());     // the same day: a week later
    assert.ok(repeatWaiting({done:true, repeat:'days:3', doneAt:at}, at + 864e5));
    assert.ok(repeatIsDue({done:true, repeat:'days:3', doneAt:at}, new Date(2026, 1, 4, 8).getTime()));
  });
  test('days are kept in order, once each; anything else is not a repeat', () => {
    assert.deepEqual(repeatDays('days:1,4'), [1, 4]);
    assert.equal(daysRepeat([4, 1, 4]), 'days:1,4'); assert.equal(daysRepeat([]), '');
    for (const bad of ['days:', 'days:4,1', 'days:1,1', 'days:7', 'days:1;2', 'yearly']) assert.ok(!okRepeat(bad), bad);
    assert.ok(okRepeat('week') && okRepeat('days:0,1,2,3,4,5,6'));
  });
  test('a reminder that comes back: its next round, and the days it shows on', () => {
    const from = new Date(2026, 11, 17, 23, 5).getTime();   // Thursday 23:05
    assert.equal(nextStart(from, 'week', from), new Date(2026, 11, 24, 23, 5).getTime());
    assert.equal(nextStart(from, 'days:0,3', from), new Date(2026, 11, 20, 23, 5).getTime());
    assert.equal(nextStart(from, 'week', new Date(2027, 0, 1).getTime()), new Date(2027, 0, 7, 23, 5).getTime());   // skips rounds already gone
    assert.equal(nextStart(new Date(2026, 0, 31, 9).getTime(), 'month', new Date(2026, 1, 1).getTime()), new Date(2026, 1, 28, 9).getTime());
    // every 15 minutes from 23:05 until 00:01, every week: the window moves on a week
    const it = { due: from + 30 * 60000, roundAt: from, every: 15, until: new Date(2026, 11, 18, 0, 1).getTime(), repeat: 'week' };
    assert.deepEqual(nextRound(it, from + 3600000), { due: nextStart(from, 'week', from), roundAt: nextStart(from, 'week', from), until: new Date(2026, 11, 25, 0, 1).getTime() });
    assert.equal(nextRound({ due: from }, from), null);
    assert.equal(remindAt(it, new Date(2026, 11, 24).getTime()), new Date(2026, 11, 24, 23, 5).getTime());
    assert.equal(remindAt(it, new Date(2026, 11, 23).getTime()), null);
  });
});

describe('parseItemText: turning what was typed into an item', () => {
  test('a plain name gets quantity 1 and a capital letter', () => {
    assert.deepEqual(parseItemText('milk'), {name:'Milk', qty:1, unit:'', note:''});
  });
  test('empty or blank input gives nothing', () => {
    assert.equal(parseItemText(''), null);
    assert.equal(parseItemText('   '), null);
  });
  test('quantity before the name', () => {
    assert.deepEqual(parseItemText('3 eggs'), {name:'Eggs', qty:3, unit:'', note:''});
    assert.deepEqual(parseItemText('3x eggs'), {name:'Eggs', qty:3, unit:'', note:''});
    assert.deepEqual(parseItemText('3 × eggs'), {name:'Eggs', qty:3, unit:'', note:''});
  });
  test('quantity after the name', () => {
    assert.deepEqual(parseItemText('eggs 12'), {name:'Eggs', qty:12, unit:'', note:''});
    assert.deepEqual(parseItemText('eggs x12'), {name:'Eggs', qty:12, unit:'', note:''});
  });
  test('a note after a dash', () => {
    assert.deepEqual(parseItemText('2 milk - full fat'), {name:'Milk', qty:2, unit:'', note:'full fat'});
    assert.deepEqual(parseItemText('Cake – chocolate, for 12'), {name:'Cake', qty:1, unit:'', note:'chocolate, for 12'});
    assert.deepEqual(parseItemText('Rent — before the 5th'), {name:'Rent', qty:1, unit:'', note:'before the 5th'});
  });
  test('a dash inside a word is not a note', () => {
    assert.deepEqual(parseItemText('t-shirt'), {name:'T-shirt', qty:1, unit:'', note:''});
  });
  test('notes are cut to 120 characters', () => {
    assert.equal(parseItemText('bread - '+'a'.repeat(200)).note.length, 120);
  });
  test('Arabic and Persian digits count as numbers', () => {
    assert.deepEqual(parseItemText('٢ خبز'), {name:'خبز', qty:2, unit:'', note:''});
    assert.deepEqual(parseItemText('خبز ۳'), {name:'خبز', qty:3, unit:'', note:''});
    assert.deepEqual(parseItemText('٢ حليب - كامل الدسم'), {name:'حليب', qty:2, unit:'', note:'كامل الدسم'});
  });
  test('a name that is only a number stays as it is', () => {
    assert.deepEqual(parseItemText('7'), {name:'7', qty:1, unit:'', note:''});
  });
});

describe('findOpenDuplicate: adding the same item again', () => {
  const items = [
    {id:'a', name:'Milk', done:false},
    {id:'b', name:'Bread', done:true},
  ];
  test('finds an unticked item with the same name, ignoring case', () => {
    assert.equal(findOpenDuplicate(items, 'milk').id, 'a');
  });
  test('ignores ticked items', () => {
    assert.equal(findOpenDuplicate(items, 'Bread'), undefined);
  });
  test('works on a Map’s values', () => {
    const m = new Map(items.map(i=>[i.id,i]));
    assert.equal(findOpenDuplicate(m.values(), 'MILK').id, 'a');
  });
});

describe('guessing the section of an item', () => {
  test('shopping items in English', () => {
    assert.equal(guessShopCat('Bananas'), 'produce');
    assert.equal(guessShopCat('Full fat milk'), 'dairy');
    assert.equal(guessShopCat('Chicken breast'), 'meat');
    assert.equal(guessShopCat('Strawberries'), 'produce');
    assert.equal(guessShopCat('Toilet paper'), 'household');
    assert.equal(guessShopCat('Diapers'), 'baby');
  });
  test('keywords match at the start of a word only', () => {
    // "bread" must not be found inside "gingerbread" etc.; "eggplant" is produce, not dairy
    assert.equal(guessShopCat('Eggplant'), 'produce');
  });
  test('shopping items in Arabic, with and without ال and a prefix', () => {
    assert.equal(guessShopCat('حليب'), 'dairy');
    assert.equal(guessShopCat('الخبز'), 'bakery');
    assert.equal(guessShopCat('والطماطم'), 'produce');
    assert.equal(guessShopCat('مناديل'), 'household');
  });
  test('an Arabic word that starts with بال is not cut short', () => {
    assert.equal(guessCat('بالونات', 'event'), 'e_decor');
    assert.equal(guessCat('بالونات ملونة', 'event'), 'e_decor');
  });
  test('unknown items go to Other', () => {
    assert.equal(guessShopCat('Something odd'), 'other');
    assert.equal(guessShopCat('شيء غريب'), 'other');
  });
  test('each list type uses its own sections', () => {
    assert.equal(guessCat('Pay the electricity bill', 'todo'), 't_bills');
    assert.equal(guessCat('Call the dentist', 'todo'), 't_calls');
    assert.equal(guessCat('Passports', 'packing'), 'p_docs');
    assert.equal(guessCat('Phone charger', 'packing'), 'p_tech');
    assert.equal(guessCat('Balloons', 'event'), 'e_decor');
    assert.equal(guessCat('دفع الإيجار', 'todo'), 't_bills');
    assert.equal(guessCat('شاحن الجوال', 'packing'), 'p_tech');
  });
  test('to-do lists have no Reminders section (reminders are their own kind)', async () => {
    assert.ok(!TYPES.todo.cats.some(c => c.id === 't_remind'));
    assert.ok(TYPES.reminders && TYPES.reminders.reminders);
    const { CHECKLIST_TYPES } = await import('../scripts/list-types.js');
    assert.ok(!CHECKLIST_TYPES.includes('reminders'));
  });
  test('reminders are grouped by when they are due', async () => {
    const { reminderGroups, reminderSummary } = await import('../scripts/list-logic.js');
    const now = new Date(2026, 11, 20, 12, 0).getTime(), H = 3600e3;
    const items = [{ name: 'later', due: now + 30 * H }, { name: 'missed', due: now - H }, { name: 'tonight', due: now + 6 * H }, { name: 'soon', due: now + H },
      { name: 'no time' }, { name: 'done', due: now + H, done: true, doneAt: now }];
    const g = reminderGroups(items, now);
    assert.deepEqual(g.map(x => [x[0], x[1].map(i => i.name)]), [['rOverdue', ['missed']], ['rToday', ['soon', 'tonight']], ['rLater', ['later']], ['rNoTime', ['no time']], ['rDone', ['done']]]);
    const S = reminderSummary(items, now);
    assert.equal(S.open, 5); assert.equal(S.done, 1); assert.equal(S.overdue, 1); assert.equal(S.next.name, 'soon');
  });
  test('the Reminders calendar shows each day its reminders, repeats included', async () => {
    const { remindersOn, reminderDays, dayStart, addDays, weekStart, remindAt } = await import('../scripts/list-logic.js');
    const at = (d, h) => new Date(2026, 11, d, h).getTime(), now = at(17, 20), today = dayStart(now);
    const items = [
      { name: 'Call mum', due: at(17, 21) },
      { name: 'Medicine', due: at(18, 9), every: 1440 },
      { name: 'Bill', due: at(17, 9) },
      { name: 'Water', due: at(17, 22), every: 15 },
      { name: 'Old', due: at(17, 23), done: true },
    ];
    assert.deepEqual(remindersOn(items, today, now).map(x => x.it.name), ['Call mum', 'Water']);   // Bill is missed: pinned on top
    assert.deepEqual(remindersOn(items, addDays(today, 3), now).map(x => [x.it.name, new Date(x.at).getHours()]), [['Medicine', 9]]);
    assert.equal(remindAt(items[3], addDays(today, 1)), null);   // every 15 minutes shows on its own day only
    assert.deepEqual([...reminderDays(items, addDays(today, -1), 4)], ['2026-12-17', '2026-12-18', '2026-12-19']);
    assert.equal(new Date(weekStart(now, 1)).getDate(), 14);   // Monday
    assert.equal(new Date(weekStart(now, 0)).getDate(), 13);   // Sunday
  });
  test('a reminder that comes again moves on to its first time after now', async () => {
    const { nextRemind, everyParts, okEvery } = await import('../scripts/list-logic.js');
    const H = 3600e3;
    assert.equal(nextRemind(0, 120, H), 2 * H);          // next one still ahead
    assert.equal(nextRemind(0, 120, 2 * H), 4 * H);      // exactly on time counts as passed
    assert.equal(nextRemind(0, 120, 26 * H), 28 * H);    // asleep for a day: skips the missed ones
    assert.deepEqual(everyParts(120), { n: 2, unit: 'hour' });
    assert.deepEqual(everyParts(20160), { n: 2, unit: 'week' });
    assert.deepEqual(everyParts(45), { n: 45, unit: 'min' });
    const { untilFrom } = await import('../scripts/list-logic.js');
    const seven = new Date(2026, 11, 20, 19, 0).getTime();
    assert.equal(untilFrom(seven, '20:00'), new Date(2026, 11, 20, 20, 0).getTime());   // same evening
    assert.equal(untilFrom(seven, '01:00'), new Date(2026, 11, 21, 1, 0).getTime());    // past midnight: next day
    assert.equal(untilFrom(seven, ''), null);
    assert.ok(okEvery(15) && okEvery(525600) && !okEvery(10) && !okEvery(1.5) && !okEvery(600000));
  });
  test('shopping and unknown types use the supermarket sections', () => {
    assert.equal(guessCat('Milk', 'shopping'), 'dairy');
    assert.equal(guessCat('Milk', undefined), 'dairy');
    assert.equal(guessCat('Milk', 'nonsense'), 'dairy');
  });
  test('the Other type has no keywords', () => {
    assert.equal(guessCat('Milk', 'general'), 'other');
  });
  test('every suggestion lands in the section it is listed under', () => {
    for (const [ty, T] of Object.entries(TYPES)){
      for (const l of ['en','ar']) for (const [name, cat] of (T.sug && T.sug[l]) || []){
        assert.equal(guessTypeCat(name, T), cat, `${ty}/${l}: ${name}`);
      }
    }
  });
});

describe('sorting', () => {
  test('items sort by name', () => {
    const out = [{name:'b'},{name:'C'},{name:'a'}].sort(byName('en')).map(i=>i.name);
    assert.deepEqual(out, ['a','b','C']);
  });
  test('items to do are grouped by section, in the section order', () => {
    const todo = [
      {name:'Milk', cat:'dairy'}, {name:'Apples', cat:'produce'}, {name:'Bananas', cat:'produce'},
      {name:'Cheese', cat:'dairy'}, {name:'Mystery', cat:'gone'},
    ];
    const g = groupBySection(todo, CATS, 'en');
    assert.deepEqual(g.map(x=>x.cat.id), ['produce','dairy','other']);
    assert.deepEqual(g[0].items.map(i=>i.name), ['Apples','Bananas']);
    assert.deepEqual(g[1].items.map(i=>i.name), ['Cheese','Milk']);
    assert.deepEqual(g[2].items.map(i=>i.name), ['Mystery'], 'an unknown section goes to Other');
  });
  test('empty sections are left out', () => {
    assert.deepEqual(groupBySection([], CATS, 'en'), []);
  });
  test('lists: oldest first, then by name', () => {
    const lists = [{name:'B', createdAt:2},{name:'Z', createdAt:1},{name:'A', createdAt:2}];
    assert.deepEqual(sortLists(lists, 'en').map(l=>l.name), ['Z','A','B']);
    assert.equal(lists[0].name, 'B', 'does not change the input');
  });
  test('my lists: the main list first', () => {
    const lists = [{id:'x', createdAt:5},{id:'main', createdAt:9},{id:'y', createdAt:1},{id:'z'}];
    assert.deepEqual(sortMyLists(lists).map(l=>l.id), ['main','z','y','x']);
  });
  test('history: newest day first, items in the order they were ticked, empty days dropped', () => {
    const trips = sortTrips([
      {id:'d1', at:100, items:[{name:'b', at:30},{name:'a', at:10}]},
      {id:'d0', at:50, items:[]},
      {id:'d2', at:200, items:[{name:'c', at:150}]},
    ]);
    assert.deepEqual(trips.map(t=>t.id), ['d2','d1']);
    assert.deepEqual(trips[1].items.map(i=>i.name), ['a','b']);
  });
});

describe('mergeRecent: the "Add again" list', () => {
  test('newest first, no repeats (ignoring case)', () => {
    const r = mergeRecent([{name:'Milk', cat:'dairy'},{name:'Bread', cat:'bakery'}], [{name:'bread', cat:'bakery', qty:2}]);
    assert.deepEqual(r, [{name:'bread', cat:'bakery'},{name:'Milk', cat:'dairy'}]);
  });
  test('keeps at most 30', () => {
    const many = Array.from({length:40}, (_,i)=>({name:'item'+i, cat:'other'}));
    const r = mergeRecent([], many);
    assert.equal(r.length, 30);
    assert.equal(r[0].name, 'item39');
  });
  test('does not change the input', () => {
    const before = [{name:'Milk', cat:'dairy'}];
    mergeRecent(before, [{name:'Eggs', cat:'dairy'}]);
    assert.equal(before.length, 1);
  });
});

describe('sharing: who may do what on a list', () => {
  const shared = [
    {uid:'mum', name:'Mum', lists:{main:'edit', trip:'view'}},
    {uid:'bro', name:'Brother', lists:{}},
    {uid:'odd', name:'Odd', lists:{main:'admin'}},
  ];
  test('my own lists: I am the owner', () => {
    assert.equal(roleOn(shared, 'me', 'me', 'main'), 'owner');
    assert.equal(roleOn(shared, 'me', null, 'main'), 'owner');
  });
  test('someone else’s list: the role they gave me for that list', () => {
    assert.equal(roleOn(shared, 'me', 'mum', 'main'), 'edit');
    assert.equal(roleOn(shared, 'me', 'mum', 'trip'), 'view');
  });
  test('a list they did not share, or a person who shares nothing: no access', () => {
    assert.equal(roleOn(shared, 'me', 'mum', 'other'), 'none');
    assert.equal(roleOn(shared, 'me', 'bro', 'main'), 'none');
    assert.equal(roleOn(shared, 'me', 'stranger', 'main'), 'none');
  });
  test('an unknown role gives no access', () => {
    assert.equal(roleOn(shared, 'me', 'odd', 'main'), 'none');
  });
  test('only the owner and editors can change a list', () => {
    assert.equal(roleCanEdit('owner'), true);
    assert.equal(roleCanEdit('edit'), true);
    assert.equal(roleCanEdit('view'), false);
    assert.equal(roleCanEdit('none'), false);
  });
  test('sharesWithMe: true only when at least one list is shared', () => {
    assert.equal(sharesWithMe(shared[0]), true);
    assert.equal(sharesWithMe(shared[1]), false);
    assert.equal(sharesWithMe({uid:'x'}), false);
    assert.equal(sharesWithMe(undefined), false);
  });
  test('email check when inviting', () => {
    assert.equal(isEmail('a@b.co'), true);
    assert.equal(isEmail('a@b'), false);
    assert.equal(isEmail('a b@c.d'), false);
    assert.equal(isEmail(''), false);
    assert.equal(isEmail('a/b@c.d'), false);   // would break the record path

  });
  test('where a list lives', () => {
    assert.equal(listBase('u1', 'main'), 'ulists/u1/');
    assert.equal(listBase('u1', undefined), 'ulists/u1/');
    assert.equal(listBase('u1', 'abc'), 'ulists/u1/lists/abc/');
  });
});

describe('dates and search', () => {
  test('dayKey uses the local date, zero padded', () => {
    assert.equal(dayKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
    assert.equal(dayKey(new Date(2026, 10, 26, 0, 1).getTime()), '2026-11-26');
  });
  test('search ignores case and extra spaces', () => {
    assert.equal(matches('Full Fat Milk', '  milk  '), true);
    assert.equal(matches('Full Fat Milk', 'fat milk'), true);
    assert.equal(matches('Full Fat Milk', 'milk bread'), false);
  });
  test('search ignores Arabic letter variants and diacritics', () => {
    assert.equal(normQ('أَرز'), 'ارز');
    assert.equal(matches('قهوة عربية', 'قهوه'), true);
    assert.equal(matches('إيجار', 'ايجار'), true);
    assert.equal(matches('مستشفى', 'مستشفي'), true);
  });
  test('search finds Arabic digits with Latin ones', () => {
    assert.equal(matches('Pay before the 5th', '٥'), true);
  });
});

describe('notes', () => {
  test('a note without a title is called by its first line', () => {
    assert.equal(noteTitle({title:'Trip', body:'Flights\nHotel'}), 'Trip');
    assert.equal(noteTitle({title:'  ', body:'\n Flights \nHotel'}), 'Flights');
    assert.equal(noteTitle({}), '');
  });
  test('the preview skips the line already used as the title', () => {
    assert.equal(noteSnippet({title:'Trip', body:'Flights\nHotel'}), 'Flights Hotel');
    assert.equal(noteSnippet({title:'', body:'Flights\nHotel\n  car'}), 'Hotel car');
  });
  test('newest first, and search looks in the title and the text (Arabic letter variants too)', () => {
    assert.deepEqual(sortNotes([{id:'a', updatedAt:1}, {id:'b', updatedAt:3}, {id:'c', updatedAt:2}]).map(n=>n.id), ['b','c','a']);
    assert.ok(noteMatches({title:'رحلة', body:'حجز الفندق'}, 'فندق'));
    assert.ok(noteMatches({title:'Trip', body:'book the hotel'}, 'HOTEL trip'));
    assert.ok(!noteMatches({title:'Trip', body:''}, 'car'));
    assert.deepEqual(sortVersions([{n:1},{n:3},{n:2}]).map(v=>v.n), [3,2,1]);
  });
  test('line changes between two versions', () => {
    assert.deepEqual(lineDiff('a\nb\nc', 'a\nB\nc\nd'), [
      {t:'same', s:'a'}, {t:'del', s:'b'}, {t:'add', s:'B'}, {t:'same', s:'c'}, {t:'add', s:'d'}]);
    assert.deepEqual(lineDiff('', 'new'), [{t:'add', s:'new'}]);
    assert.deepEqual(lineDiff('same', 'same'), [{t:'same', s:'same'}]);
    assert.deepEqual(lineDiff('gone', ''), [{t:'del', s:'gone'}, {t:'add', s:''}]);
  });
  test('notes is a list type without quantities', () => {
    assert.ok(TYPES.notes && TYPES.notes.notes && !TYPES.notes.qty);
  });
});

describe('nameKey: when two names count as the same', () => {
  test('case and extra spaces are ignored', () => {
    assert.equal(nameKey('  Big   Trip '), 'big trip');
    assert.equal(nameKey('GROCERIES'), nameKey('groceries'));
    assert.notEqual(nameKey('Trip 1'), nameKey('Trip 2'));
    assert.equal(nameKey('رحلة  الصيف'), 'رحلة الصيف');
    assert.equal(nameKey(null), '');
  });
});

describe('in-app notifications', () => {
  const w = { more: '{names} and {n} more', and: ' and ', sep: ', ' };
  test('inboxWhat names up to three things, then counts the rest', () => {
    assert.equal(inboxWhat(['Milk'], 1, w), 'Milk');
    assert.equal(inboxWhat(['Milk', 'Eggs'], 2, w), 'Milk and Eggs');
    assert.equal(inboxWhat(['Milk', 'Eggs', 'Bread'], 3, w), 'Milk, Eggs and Bread');
    assert.equal(inboxWhat(['Milk', 'Eggs', 'Bread', 'Tea', 'Rice'], 7, w), 'Milk, Eggs, Bread and 4 more');
    assert.equal(inboxWhat([], 0, w), '');
    assert.equal(inboxWhat(['حليب', 'بيض'], 2, { more: '{names} و{n} غيرها', and: ' و', sep: '، ' }), 'حليب وبيض');
  });
  test('inboxEvents drops broken entries and sorts newest first; inboxUnread counts', () => {
    const ev = inboxEvents({ events: [{ id: 'a', kind: 'added', at: 1 }, null, { kind: 'x' }, { id: 'b', kind: 'ticked', at: 5, read: true }] });
    assert.deepEqual(ev.map(e => e.id), ['b', 'a']);
    assert.equal(inboxUnread(ev), 1);
    assert.deepEqual(inboxEvents(null), []);
  });
  test('inboxFresh: unread events not seen yet, or grown since', () => {
    const seen = new Map([['a', 1], ['b', 2]]);
    const ev = [{ id: 'a', at: 1 }, { id: 'b', at: 3 }, { id: 'c', at: 4 }, { id: 'd', at: 4, read: true }];
    assert.deepEqual(inboxFresh(ev, seen).map(e => e.id), ['b', 'c']);
  });
});

describe('budgets: amounts, totals and what is left', () => {
  test('parseAmount reads the ways people type money', () => {
    assert.equal(parseAmount('12.5'), 12.5);
    assert.equal(parseAmount('1,250'), 1250);
    assert.equal(parseAmount('1,250.75'), 1250.75);
    assert.equal(parseAmount('12,5'), 12.5);
    assert.equal(parseAmount('٣٥٫٧٥'), 35.75);
    assert.equal(parseAmount('١٬٢٠٠'), 1200);
    assert.equal(parseAmount('-20'), -20);
    assert.equal(parseAmount('SAR 40'), 40);
    assert.equal(parseAmount('0.005'), 0.01);
    assert.equal(parseAmount(''), null);
    assert.equal(parseAmount('abc'), null);
    assert.equal(parseAmount('1.2.3'), null);
    assert.equal(parseAmount('2000000000'), null);
  });
  test('splitEntryText takes the number at either end as the amount', () => {
    assert.deepEqual(splitEntryText('Coffee 12.5'), { name: 'Coffee', amount: 12.5 });
    assert.deepEqual(splitEntryText('45 cinema tickets'), { name: 'cinema tickets', amount: 45 });
    assert.deepEqual(splitEntryText('قهوة ١٥'), { name: 'قهوة', amount: 15 });
    assert.deepEqual(splitEntryText('Rent'), { name: 'Rent', amount: null });
    assert.deepEqual(splitEntryText('7up 3'), { name: '7up', amount: 3 });
    assert.equal(splitEntryText('  '), null);
  });
  test('budgetLevel gives the spent percentage and green/orange/red level, the same as the note under the bar', () => {
    const end = new Date(2026, 11, 31);   // last day of the month: never ahead, so green until the limit
    const L = (spent, lim) => budgetLevel(budgetSummary([{ amount: spent }], lim), end);
    assert.equal(L(10, null), null);
    assert.deepEqual(L(1155.5, 10000), { pct: 12, level: 'ok' });
    assert.deepEqual(L(69.9, 100), { pct: 70, level: 'ok' });
    assert.deepEqual(L(70, 100), { pct: 70, level: 'ok' });
    assert.deepEqual(L(90, 100), { pct: 90, level: 'ok' });
    assert.deepEqual(L(90.5, 100), { pct: 91, level: 'ok' });
    assert.deepEqual(L(125, 100), { pct: 125, level: 'high' });
    assert.deepEqual(L(0, 100), { pct: 0, level: 'ok' });
    assert.deepEqual(budgetLevel(budgetSummary([{ amount: -20 }], 100), end), { pct: 0, level: 'ok' });
    // on 5 December 45% spent is ahead of the month (normal 16%): orange; 12% is fine: green
    const dec5 = new Date(2026, 11, 5, 17);
    assert.equal(budgetLevel(budgetSummary([{ amount: 4500 }], 10000), dec5).level, 'warn');
    assert.equal(budgetLevel(budgetSummary([{ amount: 1155.5 }], 10000), dec5).level, 'ok');
    assert.equal(budgetLevel(budgetSummary([{ amount: 9500 }], 10000), dec5).level, 'warn');
    assert.equal(budgetLevel(budgetSummary([{ amount: 10001 }], 10000), dec5).level, 'high');
    // 75% spent on 23 December is normal for the day (74%): green, like its "on track" note
    assert.equal(budgetLevel(budgetSummary([{ amount: 2700 }], 3600), new Date(2026, 11, 23, 9)).level, 'ok');
  });
  test('budgetPeriod: the calendar month, with the days left counting today', () => {
    assert.equal(budgetPeriod({}, [], new Date(2026, 11, 5, 17)).left, 27);
    assert.equal(budgetPeriod({}, [], new Date(2026, 11, 31, 23)).left, 1);
    assert.equal(budgetPeriod({}, [], new Date(2027, 1, 1)).left, 28);
    assert.equal(budgetPeriod({}, [], new Date(2028, 1, 1)).left, 29);
    assert.equal(budgetPeriod({}, [], new Date(2026, 3, 30)).left, 1);
  });
  test('budgetPeriod: a month started early runs from that day to the end of the new month', () => {
    const l = { month: '2027-01', monthFrom: '2026-12-26' };
    const P = d => { const { month, days, gone, left, early } = budgetPeriod(l, [], d); return { month, days, gone, left, early }; };
    assert.deepEqual(P(new Date(2026, 11, 26, 22)), { month: '2027-01', days: 37, gone: 1, left: 37, early: true });
    assert.deepEqual(P(new Date(2027, 0, 1, 8)), { month: '2027-01', days: 37, gone: 7, left: 31, early: true });
    assert.equal(P(new Date(2027, 0, 31)).left, 1);
    // nobody started February: the calendar's month again
    assert.deepEqual(P(new Date(2027, 1, 1)), { month: '2027-02', days: 28, gone: 1, left: 28, early: false });
    // started on time, or a few days late: the whole month
    assert.deepEqual(budgetPeriod({ month: '2027-01', monthFrom: '2027-01-03' }, [], new Date(2027, 0, 5)).days, 31);
    assert.deepEqual(budgetPace(budgetSummary([], 3600), new Date(2026, 11, 26, 22), budgetPeriod(l, [], new Date(2026, 11, 26, 22))),
      { days: 37, left: 37, normal: 97.3, normalPct: 3, spentPct: 0, daily: 97.29, ahead: false });
  });
  test('budgetPeriod: budgets closed before the month was saved work it out from their past months', () => {
    const p = (from, at) => ({ period: true, from: +from, at: +at });
    const M = (ps, now) => budgetPeriod({}, ps, now).month;
    const dec26 = p(new Date(2026, 11, 5), new Date(2026, 11, 26, 21));
    assert.equal(M([dec26], new Date(2026, 11, 26, 22)), '2027-01');
    // the month before was closed early too (newest first, as History keeps them)
    assert.equal(M([p(new Date(2026, 10, 27), new Date(2026, 11, 26)), p(new Date(2026, 10, 2), new Date(2026, 10, 26))], new Date(2026, 11, 27)), '2027-01');
    // November closed at the start of December, or late in it; a fresh start early in the month
    assert.equal(M([p(new Date(2026, 10, 3), new Date(2026, 11, 2))], new Date(2026, 11, 3)), '2026-12');
    assert.equal(M([p(new Date(2026, 10, 3), new Date(2026, 11, 26))], new Date(2026, 11, 27)), '2026-12');
    assert.equal(M([p(new Date(2026, 11, 3), new Date(2026, 11, 8))], new Date(2026, 11, 9)), '2026-12');
  });
  test('budgetPeriod: a budget stays on its month until a new one is started', () => {
    const jan1 = new Date(2027, 0, 1, 9), es = [{ amount: 9455, createdAt: +new Date(2026, 11, 2) }, { amount: 0, createdAt: +jan1 }];
    const P = (l, ps, now, e = es) => { const { month, left, ended } = budgetPeriod(l, ps, now, e); return [month, left, ended]; };
    assert.deepEqual(P({}, [], new Date(2026, 11, 31, 23)), ['2026-12', 1, false]);
    assert.deepEqual(P({}, [], jan1), ['2026-12', 0, true]);
    assert.deepEqual(P({}, [], new Date(2027, 2, 5)), ['2026-12', 0, true]);
    // no countdown or warning any more; red only when over the limit
    const S = budgetSummary(es, 10000), per = budgetPeriod({}, [], jan1, es);
    assert.equal(budgetPace(S, jan1, per), null);
    assert.deepEqual(budgetLevel(S, jan1, per), { pct: 95, level: 'ok' });
    assert.equal(budgetLevel(budgetSummary(es, 9000), jan1, per).level, 'high');
    assert.equal(newMonthChoices({}, [], es, jan1).suggested, '2027-01');
    // January started early, with amounts from December: on January, and over only in February
    const jan = { month: '2027-01', monthFrom: '2026-12-26' }, dec27 = [{ createdAt: +new Date(2026, 11, 27) }];
    assert.deepEqual(P(jan, [], jan1, dec27), ['2027-01', 31, false]);
    assert.deepEqual(P(jan, [], new Date(2027, 1, 1), dec27), ['2027-01', 0, true]);
    // the same when History says so (started before v168)
    assert.deepEqual(P({}, [{ period: true, from: +new Date(2026, 11, 5), at: +new Date(2026, 11, 26) }], jan1, dec27), ['2027-01', 31, false]);
    // nothing spent: there is nothing to finish
    assert.deepEqual(P({ month: '2026-12' }, [], jan1, []), ['2027-01', 31, false]);
  });
  test('newMonthChoices suggests the month after the one the budget is on', () => {
    const C = (l, first, now) => newMonthChoices(l, [], [{ createdAt: +first }], now);
    assert.deepEqual(C({}, new Date(2026, 11, 5), new Date(2026, 11, 26)), { months: ['2026-12', '2027-01'], suggested: '2027-01' });
    assert.equal(C({}, new Date(2026, 11, 5), new Date(2027, 0, 2)).suggested, '2027-01');
    // January started on 26 December, closed on 26 January and on 2 February
    const jan = { month: '2027-01', monthFrom: '2026-12-26' };
    assert.equal(C(jan, new Date(2026, 11, 27), new Date(2027, 0, 26)).suggested, '2027-02');
    assert.equal(C(jan, new Date(2026, 11, 27), new Date(2027, 1, 2)).suggested, '2027-02');
    // moved to History on 1 January without a new month: January, not February
    assert.equal(newMonthChoices({ paused: true }, [{ period: true, from: +new Date(2026, 11, 2), at: +new Date(2027, 0, 1) }], [], new Date(2027, 0, 1)).suggested, '2027-01');
    // never further than the next month
    assert.equal(C(jan, new Date(2026, 11, 27), new Date(2026, 11, 28)).suggested, '2027-01');
  });
  test('budgetPace compares spending with how far the month has gone', () => {
    const P = (spent, lim, when) => budgetPace(budgetSummary([{ amount: spent }], lim), when);
    const dec5 = new Date(2026, 11, 5, 17);
    assert.equal(P(10, null, dec5), null);
    // 5 Dec: 5 of 31 days gone → normal 1,612.90 of 10,000 (16%); 4,500 spent (45%) is ahead
    assert.deepEqual(P(4500, 10000, dec5), { days: 31, left: 27, normal: 1612.9, normalPct: 16, spentPct: 45, daily: 203.7, ahead: true });
    // 12% spent on 5 Dec is fine
    assert.equal(P(1155.5, 10000, dec5).ahead, false);
    // just under 10 points ahead → no warning; 10 or more → warning
    assert.equal(P(2500, 10000, dec5).ahead, false);
    assert.equal(P(2613, 10000, dec5).ahead, true);
    // over the limit already shows red, not this note; daily is 0
    const o = P(12000, 10000, dec5); assert.equal(o.ahead, false); assert.equal(o.daily, 0);
    // last day: everything may be spent
    assert.equal(P(9900, 10000, new Date(2026, 11, 31)).ahead, false);
  });
  test('budgetSummary adds up without float drift and says what is left', () => {
    const es = [{ amount: 0.1 }, { amount: 0.2 }, { amount: 10 }];
    assert.deepEqual(budgetSummary(es, null), { total: 10.3, limit: null, left: null, over: false, ratio: 0 });
    const s = budgetSummary(es, 20);
    assert.equal(s.left, 9.7); assert.equal(s.over, false); assert.ok(Math.abs(s.ratio - 0.515) < 1e-9);
    const o = budgetSummary([{ amount: 25 }], 20);
    assert.equal(o.left, -5); assert.equal(o.over, true); assert.equal(o.ratio, 1);
    assert.equal(budgetSummary([{ amount: 30 }, { amount: -10 }], 0).total, 20);
    assert.equal(budgetSummary([], 100).left, 100);
  });
  test('entries newest first; amounts formatted with or without cents', () => {
    assert.deepEqual(sortEntries([{ name: 'a', createdAt: 1 }, { name: 'b', createdAt: 3 }]).map(e => e.name), ['b', 'a']);
    assert.equal(fmtAmount(1250, 'en'), '1,250');
    assert.equal(fmtAmount(12.5, 'en', 'SAR'), '12.50 SAR');
    assert.equal(fmtAmount(-5, 'en'), '-5');
  });
});

// ---- weight tracker (v109) ----
import { parseWeight, splitWeighIn, weightSummary, weightGood, fmtWeight, sortWeighIns, weightJump, goalFits } from "../scripts/list-logic.js";
test('weight: typed weights and weigh-ins', () => {
  assert.equal(parseWeight('82.4'), 82.4);
  assert.equal(parseWeight('82,45'), 82.5);
  assert.equal(parseWeight('٨٢٫٤'), 82.4);
  assert.equal(parseWeight('0.5'), null);
  assert.equal(parseWeight('2000'), null);
  assert.equal(parseWeight('abc'), null);
  assert.deepEqual(splitWeighIn('82.4'), { weight: 82.4, note: '' });
  assert.deepEqual(splitWeighIn('82.4 after the gym'), { weight: 82.4, note: 'after the gym' });
  assert.deepEqual(splitWeighIn('بعد الإجازة ٨٠'), { weight: 80, note: 'بعد الإجازة' });
  assert.equal(splitWeighIn('feeling good'), null);
  assert.equal(splitWeighIn(''), null);
});
test('weight: summary when losing toward a goal', () => {
  const ws = [{ id: 'b', weight: 90, day: '2026-12-03' }, { id: 'a', weight: 91.2, day: '2026-12-01' }, { id: 'c', weight: 89.4, day: '2026-12-08' }];
  assert.deepEqual(sortWeighIns(ws).map(w => w.id), ['a', 'b', 'c']);
  const S = weightSummary(ws, 92, 82);
  assert.equal(S.current, 89.4); assert.equal(S.change, -0.6); assert.equal(S.total, -2.6);
  assert.equal(S.moved, 2.6); assert.equal(S.toGo, 7.4); assert.equal(S.pct, 26); assert.equal(S.reached, false); assert.equal(S.lose, true);
  assert.equal(weightGood(S.change, S.lose), true);
  assert.equal(weightGood(0.4, true), false);
  assert.equal(weightGood(0, true), null);
});
test('weight: gaining, goal reached, no goal, no start', () => {
  const up = weightSummary([{ weight: 61, day: '2026-12-01' }, { weight: 63.5, day: '2026-12-09' }], 60, 63);
  assert.equal(up.lose, false); assert.equal(up.reached, true); assert.equal(up.pct, 100); assert.equal(up.toGo, 0); assert.equal(up.moved, 3.5);
  const noGoal = weightSummary([{ weight: 80, day: '2026-12-01' }, { weight: 79, day: '2026-12-02' }], null, null);
  assert.equal(noGoal.start, 80); assert.equal(noGoal.pct, null); assert.equal(noGoal.toGo, null); assert.equal(noGoal.change, -1);
  const one = weightSummary([{ weight: 88, day: '2026-12-01' }], 90, 80);
  assert.equal(one.change, -2); assert.equal(one.pct, 20);
  const none = weightSummary([], 90, 80);
  assert.equal(none.count, 0); assert.equal(none.current, 90); assert.equal(none.change, null);
  // moving away from the goal never shows below 0%
  assert.equal(weightSummary([{ weight: 93, day: '2026-12-01' }], 90, 80).pct, 0);
});
test('weight: formatting', () => {
  assert.equal(fmtWeight(82.4, 'en', 'kg'), '82.4 kg');
  assert.equal(fmtWeight(82, 'en'), '82');
});
test('weight: lose or gain as chosen, big jumps, goals on the right side', () => {
  // chosen "gain": going up is moving toward the goal even before a goal is set
  const g = weightSummary([{ weight: 61, day: '2026-12-01' }, { weight: 62, day: '2026-12-02' }], 60, null, 'gain');
  assert.equal(g.lose, false); assert.equal(g.moved, 2); assert.equal(weightGood(g.change, g.lose), true);
  // chosen "lose": far below the goal still counts as reached, never past 100%
  const l = weightSummary([{ weight: 86, day: '2026-12-01' }], 101, 87, 'lose');
  assert.equal(l.reached, true); assert.equal(l.pct, 100); assert.equal(l.toGo, 0);
  assert.equal(weightJump(30, [{ weight: 90, day: '2026-12-01' }], 101), 90);
  assert.equal(weightJump(88, [{ weight: 90, day: '2026-12-01' }], 101), null);
  assert.equal(weightJump(70, [], 101), 101);
  assert.equal(goalFits(101, 87, 'lose'), true); assert.equal(goalFits(101, 110, 'lose'), false);
  assert.equal(goalFits(60, 70, 'gain'), true); assert.equal(goalFits(60, 55, 'gain'), false);
  assert.equal(goalFits(60, null, 'gain'), true);
});

// ---- collect money (v138) ----
import { collectSummary, collectBanks, sortCollect, collectMethod, collectPaid, SA_BANKS, findBank, bankName } from '../scripts/list-logic.js';
describe('collect money', () => {
  const es = [
    { id:'a', name:'Amr', amount:100, method:'cash', paid:true, createdAt:1, paidAt:5 },
    { id:'b', name:'Sara', amount:150, method:'bank', bank:'SNB', toBank:'Al Rajhi', paid:true, createdAt:2, paidAt:6 },
    { id:'c', name:'Omar', amount:50, method:'bank', bank:'Al Rajhi', toBank:' al rajhi ', paid:true, createdAt:3, paidAt:7 },
    { id:'d', name:'Lina', amount:100, method:'bank', bank:'SNB', toBank:'Albilad', paid:false, createdAt:4 },
    { id:'f', name:'Old', amount:20, method:'bank', bank:'Riyad', paid:true, createdAt:8, paidAt:9 },
    { id:'e', name:'Huda', amount:100, paid:false, createdAt:0 },
  ];
  test('adds up what came in and what is still to come', () => {
    const C = collectSummary(es, 1000);
    assert.equal(C.collected, 320); assert.equal(C.pending, 200); assert.equal(C.total, 520);
    assert.equal(C.paidCount, 4); assert.equal(C.waitCount, 2);
    assert.equal(C.goal, 1000); assert.equal(C.left, 680); assert.equal(C.pct, 32); assert.equal(C.reached, false);
  });
  test('without a goal there is no bar', () => {
    const C = collectSummary(es, null);
    assert.equal(C.goal, null); assert.equal(C.pct, null); assert.equal(C.left, null);
  });
  test('the goal is reached once enough came in, and the bar stops at 100', () => {
    const C = collectSummary(es, 250);
    assert.equal(C.reached, true); assert.equal(C.pct, 100); assert.equal(C.left, 0);
  });
  test('by where it was received: cash first, then my banks (typed differently counts once), unpaid left out', () => {
    const ways = collectSummary(es).byMethod.map(w => [w.method, w.bank, w.amount, w.count]);
    assert.deepEqual(ways, [['cash', '', 100, 1], ['bank', 'Al Rajhi Bank', 200, 2], ['bank', '', 20, 1]]);
  });
  test('older entries without a method or paid flag count as paid cash', () => {
    assert.equal(collectMethod({}), 'cash'); assert.equal(collectPaid({}), true); assert.equal(collectPaid({ paid:false }), false);
  });
  test('banks used before, most used first', () => {
    assert.deepEqual(collectBanks(es), ['Saudi National Bank (SNB)', 'Al Rajhi Bank', 'Riyad Bank']);
    assert.deepEqual(collectBanks(es, 'toBank'), ['Al Rajhi Bank', 'Bank Albilad']);
  });
  test('banks in Saudi Arabia: found by English, Arabic or short names, shown in the reader’s language', () => {
    assert.equal(findBank('al rajhi').en, 'Al Rajhi Bank'); assert.equal(findBank('الراجحي').en, 'Al Rajhi Bank');
    assert.equal(findBank(' SNB ').ar, 'البنك الأهلي السعودي'); assert.equal(findBank('Albelad').en, 'Bank Albilad');
    assert.equal(findBank('My credit union'), null); assert.equal(findBank(''), null);
    assert.equal(bankName('Bank Albilad', 'ar'), 'بنك البلاد'); assert.equal(bankName('بنك البلاد', 'en'), 'Bank Albilad');
    assert.equal(bankName(' My credit union ', 'ar'), 'My credit union');
    assert.ok(SA_BANKS.length >= 10 && SA_BANKS.every(b => b.en && b.ar));
  });
  test('still to pay first (oldest first), then paid (newest first)', () => {
    assert.deepEqual(sortCollect(es).map(e => e.id), ['e', 'd', 'f', 'c', 'b', 'a']);
  });
});

describe('amount boxes with thousands commas (v145)', () => {
  test('groupAmount puts commas in as you type, keeps up to 2 decimals', () => {
    assert.equal(groupAmount('1250'), '1,250');
    assert.equal(groupAmount('1,2505'), '12,505');
    assert.equal(groupAmount('1250.5'), '1,250.5');
    assert.equal(groupAmount('1250.'), '1,250.');
    assert.equal(groupAmount('1000000.999'), '1,000,000.99');
    assert.equal(groupAmount('٣٥٠٠٫٥'), '3,500.5');
    assert.equal(groupAmount('-2000'), '-2,000');
    assert.equal(groupAmount('.5'), '0.5');
    assert.equal(groupAmount(''), '');
  });
  test('a comma typed as the decimal point becomes a point', () => {
    assert.equal(groupAmount('12,', true), '12.');
    assert.equal(groupAmount('1,250,5', true), '1,250.5');
  });
  test('what the box shows reads back as the same amount', () => {
    for (const v of [5, 999, 1000, 1250.5, 2500, 1234567.89, -40]) assert.equal(parseAmount(amountIn(v)), v);
    assert.equal(amountIn(2500), '2,500'); assert.equal(amountIn(null), '');
  });
});

// ---- savings circle (v158) ----
import { circleSummary, leavePlan, circleDate, circlePaid, moveTurn, drawLots, sortCircle } from '../scripts/list-logic.js';
describe('savings circle', () => {
  const day = ms => { const d = new Date(ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };
  const list = { each: 1000, every: 'month', startDay: '2027-01-31', startedAt: 1 };
  const ms = [{ id: 'c', name: 'C', turn: 3 }, { id: 'a', name: 'A', turn: 1, gotAt: 5, pays: { 1: 1, 2: 2 } }, { id: 'b', name: 'B', turn: 2, pays: { 1: 1 } }];
  test('rounds fall every month (the last day when a month is short), 2 weeks or week', () => {
    assert.deepEqual([1, 2, 3, 12, 13].map(r => day(circleDate('2027-01-31', 'month', r))), ['2027-1-31', '2027-2-28', '2027-3-31', '2027-12-31', '2028-1-31']);
    assert.equal(day(circleDate('2026-12-24', '2weeks', 2)), '2027-1-7'); assert.equal(day(circleDate('2026-12-24', 'week', 3)), '2027-1-7');
    assert.equal(circleDate('', 'month', 1), null);
  });
  test('the pot is everyone’s share, one round per member, and the current round is the first not handed over', () => {
    const C = circleSummary(ms, list);
    assert.equal(C.n, 3); assert.equal(C.pot, 3000); assert.equal(C.now, 2); assert.equal(C.given, 1); assert.equal(C.done, false); assert.equal(C.started, true); assert.equal(C.untouched, false);
    assert.deepEqual(C.rounds.map(r => [r.who.id, r.paidCount, r.collected]), [['a', 2, 2000], ['b', 1, 1000], ['c', 0, 0]]);
    assert.deepEqual(C.late.map(x => [x.who.id, x.round]), [['c', 1]]);
    assert.equal(circlePaid(ms[1], 2), true); assert.equal(circlePaid(ms[0], 1), false);
    const all = circleSummary(ms.map(m => ({ ...m, gotAt: 9 })), list); assert.equal(all.done, true); assert.equal(all.now, null);
    const none = circleSummary([], { each: 100 }); assert.equal(none.pot, 0); assert.equal(none.done, false);
  });
  test('moving a turn closes the others up and never touches someone who received the pot', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, turn: i + 1, ...(i === 0 ? { gotAt: 1 } : {}) }));
    assert.deepEqual(moveTurn(five, 'e', 2), ['a', 'e', 'b', 'c', 'd']);
    assert.deepEqual(moveTurn(five, 'b', 4), ['a', 'c', 'd', 'b', 'e']);
    assert.deepEqual(moveTurn(five, 'b', 1), ['a', 'b', 'c', 'd', 'e']); assert.deepEqual(moveTurn(five, 'a', 3), ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(sortCircle([{ id: 'x', turn: 1, createdAt: 2 }, { id: 'y', turn: 1, createdAt: 1 }]).map(m => m.id), ['y', 'x']);
  });
  test('someone who leaves before their turn gets back what they paid, and it comes out even for everybody', () => {
    for (let n = 2; n <= 7; n++) for (let given = 0; given < n; given++) for (let at = given; at < n; at++){
      const pays = Object.fromEntries(Array.from({ length: given }, (_, r) => [r + 1, 1]));
      const five = Array.from({ length: n }, (_, i) => ({ id: 'm' + i, turn: i + 1, pays, ...(i < given ? { gotAt: 1 } : {}) }));
      const p = leavePlan(five, 'm' + at, list);
      if (n === 2 && !given){ assert.equal(p.blocked, 'alone'); continue; }
      assert.equal(p.blocked, ''); assert.equal(p.rounds, n - 1); assert.equal(p.paid, given * 1000); assert.equal(Object.keys(p.owed).length, given);
      // each receiver got n shares, gives one back, and pays n - 1: nobody gains or loses
      for (const x of p.from) assert.equal(n * 1000 - p.owed[x.id] * 1000 - p.pot, 0);
      const after = circleSummary([...p.rest, { ...five[at], leftAt: 5, leftGot: given, owed: p.owed, back: {} }], list);
      assert.equal(after.n, n - 1); assert.equal(after.left[0].amount, given * 1000); assert.equal(after.left[0].canReturn, true); assert.equal(after.done, given === n - 1);
    }
  });
  test('someone who joins after the start pays the earlier rounds too, and it comes out even for everybody', () => {
    for (let n = 2; n <= 6; n++) for (let given = 0; given < n; given++){
      const ms = Array.from({ length: n }, (_, i) => ({ id: 'm' + i, turn: i + 1, pays: Object.fromEntries(Array.from({ length: given }, (_, r) => [r + 1, 1])), ...(i < given ? { gotAt: 1 } : {}) }));
      const C = circleSummary([...ms, { id: 'x', turn: n + 1, joined: given + 1, pays: {} }], list);
      assert.equal(C.n, n + 1); assert.equal(C.now, given + 1); assert.equal(C.late.length, given);
      const dues = C.joined[0] ? C.joined[0].dues : []; assert.deepEqual(dues.map(d => d.to.id), ms.slice(0, given).map(m => m.id)); assert.equal(C.joined[0] ? C.joined[0].owes : 0, given * 1000);
      // an earlier receiver got n shares, gets one more now, and pays n + 1
      for (const d of dues) assert.equal(n * 1000 + 1000 - C.pot, 0, d.to.id);
    }
    const paid = circleSummary([{ id: 'a', turn: 1, gotAt: 1, pays: { 1: 1 } }, { id: 'x', turn: 2, joined: 2, pays: { 1: 7 } }], list); assert.equal(paid.joined[0].owes, 0); assert.equal(paid.late.length, 0);
  });
  test('leaving: payments ahead come from the money in hand, a prepaid last round counts, and after receiving the rest is owed', () => {
    const four = [{ id: 'a', turn: 1, gotAt: 1, pays: { 1: 1 } }, { id: 'b', turn: 2, pays: { 1: 1, 2: 1, 3: 1 } }, { id: 'c', turn: 3, pays: {} }, { id: 'd', turn: 4, pays: { 1: 1 } }];
    const p = leavePlan(four, 'b', list); assert.deepEqual(p.owed, { a: 1, pot: 2 }); assert.equal(p.inHand, 2000);
    assert.deepEqual(leavePlan(four, 'c', list).owed, {});
    const ahead = i => four.map((m, k) => k === i ? { ...m, pays: { ...m.pays, 4: 1 } } : m);
    assert.equal(leavePlan(ahead(0), 'b', list).blocked, ''); assert.equal(leavePlan(ahead(3), 'b', list).blocked, 'ahead');
    const got = leavePlan(four, 'a', list); assert.equal(got.got, true); assert.equal(got.rest, 3000); assert.equal(got.rounds, 3);
    const C = circleSummary(four.map(m => m.id === 'a' ? { ...m, leftAt: 9 } : m), list); assert.equal(C.n, 4); assert.equal(C.left[0].amount, 3000); assert.equal(C.left[0].out, false);
  });
  test('someone who left after receiving and paid all the rest is not counted in the pots still to come', () => {
    const upTo = k => Object.fromEntries(Array.from({ length: k }, (_, r) => [r + 1, 10]));
    // eleven people, 2,000 each; the second received, left at 50 and paid everything at 60; three pots are handed over
    const make = (over = {}) => Array.from({ length: 11 }, (_, i) => ({ id: 'm' + i, turn: i + 1, createdAt: 1, pays: upTo(3), ...(i < 3 ? { gotAt: 20 + i } : {}), ...(i === 1 ? { leftAt: 50, pays: { ...upTo(3), ...Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 11].map(r => [r, 60])) }, ...over } : {}) }));
    const l = { ...list, each: 2000 }, C = circleSummary(make(), l), R = C.rounds[3];
    assert.equal(C.n, 11); assert.equal(C.now, 4); assert.equal(R.pot, 20000); assert.equal(R.collected, 0); assert.equal(R.paidCount, 0); assert.equal(R.people.length, 10); assert.equal(R.waiting.length, 10); assert.deepEqual(R.settled.map(m => m.id), ['m1']);
    assert.deepEqual(C.rounds.map(r => r.pot), [22000, 22000, 22000, 20000, 20000, 20000, 20000, 20000, 20000, 20000, 20000]); assert.equal(C.rounds[0].paidCount, 11);
    // still counted while something is owed, or before they leave; the pot stays as it was when it is handed over later
    assert.equal(circleSummary(make({ pays: upTo(5) }), l).rounds[3].pot, 22000); assert.equal(circleSummary(make({ leftAt: 0 }), l).rounds[3].pot, 22000);
    const later = make(); later[3].gotAt = 70; assert.equal(circleSummary(later, l).rounds[3].pot, 20000);
    // a pot handed over before they had paid it all was a full one
    const before = make(); before[3].gotAt = 55; assert.equal(circleSummary(before, l).rounds[3].pot, 22000);
    // marked round by round before leaving counts the same; a newcomer afterwards changes only their own round
    assert.equal(circleSummary(make({ pays: upTo(11) }), l).rounds[3].pot, 20000);
    const J = circleSummary([...make(), { id: 'x', turn: 12, joined: 4, createdAt: 80, pays: {} }], l); assert.equal(J.rounds[3].pot, 22000); assert.equal(J.rounds[3].people.length, 11); assert.equal(J.rounds[11].people.length, 12);
  });
  test('drawing lots keeps everyone once and reaches every order', () => {
    const seen = new Set(); for (let i = 0; i < 600; i++) seen.add(drawLots(['a', 'b', 'c']).join(''));
    assert.deepEqual([...seen].sort(), ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
  });
});

// ---- contacts (v171) ----
import { cleanLabels, isPlainBook, labelsOf, allLabels, hasLabel, sortContacts, dialNumber, whatsappNumber, webLink, contactMatches, vCard } from '../scripts/list-logic.js';
describe('contacts', () => {
  test('sortContacts goes A to Z without changing what it is given', () => {
    const cs = [{ name: 'omar' }, { name: 'Adam' }, { name: 'Layla' }];
    assert.deepEqual(sortContacts(cs, 'en').map(c => c.name), ['Adam', 'Layla', 'omar']); assert.equal(cs[0].name, 'omar');
  });
  test('dialNumber and whatsappNumber read numbers as people write them', () => {
    assert.equal(dialNumber('+966 (55) 000-0101'), '+966550000101'); assert.equal(dialNumber('٠٥٥ ٠٠٠ ٠١٠١'), '0550000101'); assert.equal(dialNumber('none'), '');
    assert.equal(whatsappNumber('+966 55 000 0101'), '966550000101'); assert.equal(whatsappNumber('00966550000101'), '966550000101');
    assert.equal(whatsappNumber('055 000 0101'), '966550000101'); assert.equal(whatsappNumber('966550000101'), '966550000101');
    assert.equal(whatsappNumber('011 000 0102'), ''); assert.equal(whatsappNumber('*123#'), ''); assert.equal(whatsappNumber(''), '');
  });
  test('webLink makes only web addresses into links', () => {
    assert.equal(webLink('example.com'), 'https://example.com/'); assert.equal(webLink('http://example.com/a?b=1'), 'http://example.com/a?b=1'); assert.equal(webLink('example.com:8080/x'), 'https://example.com:8080/x');
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)//a.b', 'data:text/html,x', 'ask reception', 'nothing', '']) assert.equal(webLink(bad), '', bad);
  });
  test('labels: cleaned, once each, and an old group\'s name counts until they are changed', () => {
    assert.deepEqual(cleanLabels([' Gold  market', 'gold MARKET', '', null, 'x'.repeat(50)]), ['Gold market', 'x'.repeat(40)]);
    assert.equal(cleanLabels(Array.from({ length: 20 }, (_, i) => 'L' + i)).length, 10); assert.deepEqual(cleanLabels('Work'), []);
    const plain = ['Contacts', 'جهات الاتصال'];
    for (const n of ['contacts', 'Contacts 2', 'جهات الاتصال']) assert.equal(isPlainBook(n, plain), true, n);
    assert.equal(isPlainBook('Work contacts', plain), false);
    assert.deepEqual(labelsOf({}, { name: 'Gold Market' }, plain), ['Gold Market']); assert.deepEqual(labelsOf({ labels: [] }, { name: 'Gold Market' }, plain), []); assert.deepEqual(labelsOf({}, { name: 'Contacts' }, plain), []);
    assert.deepEqual(allLabels([{ labels: ['Work', 'Family'] }, { labels: ['work'] }, {}], 'en'), ['Family', 'Work']);
    assert.equal(hasLabel({ labels: ['Work'] }, 'WORK'), true); assert.equal(contactMatches({ name: 'A', labels: ['Gold'] }, 'gold'), true);
  });
  test('contactMatches finds any detail, and a number however it is spaced', () => {
    const c = { name: 'Omar Haddad', company: 'Najd Trading', phone: '+966 55 000 0101', email: 'omar@example.com', note: 'expo' };
    for (const q of ['haddad', 'najd', 'expo', 'omar@ex', '55000', '055 000 01', '٠٥٥٠٠٠']) assert.equal(contactMatches(c, q), true, q);
    for (const q of ['layla', '777', '966551']) assert.equal(contactMatches(c, q), false, q);
    assert.equal(contactMatches({ name: 'A' }, '123'), false);
  });
  test('vCard writes what phones read, with special characters escaped', () => {
    const v = vCard({ name: 'Omar Ali Haddad', job: 'Sales; Manager', company: 'Najd, Trading', phone: '+966 55 000 0101', email: 'omar@example.com', web: 'example.com', address: 'King Road', note: 'a\nb' });
    assert.ok(v.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Haddad;Omar Ali;;;\r\nFN:Omar Ali Haddad\r\n')); assert.ok(v.endsWith('END:VCARD\r\n'));
    for (const l of ['TITLE:Sales\\; Manager', 'ORG:Najd\\, Trading', 'TEL;TYPE=CELL:+966550000101', 'EMAIL;TYPE=INTERNET:omar@example.com', 'URL:https://example.com/', 'ADR;TYPE=WORK:;;King Road;;;;', 'NOTE:a\\nb']) assert.ok(v.includes('\r\n' + l + '\r\n'), l);
    assert.ok(vCard({ name: 'Omar' }).includes('N:;Omar;;;'));
  });
});
