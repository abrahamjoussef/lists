// List types: each type has its own sections, words used to guess a section, and suggested items.
// 'shopping' keeps the original supermarket sections (their names are texts, see translations.js).

export const TYPES = {
  shopping: { e:'🛒', icon:'🛒', qty:true },
  todo: {
    e:'✅', icon:'✅', qty:false,
    cats:[ {id:'t_home', e:'🏠'}, {id:'t_errands', e:'🚗'}, {id:'t_work', e:'💼'}, {id:'t_calls', e:'📞'}, {id:'t_bills', e:'💳'}, {id:'other', e:'📌'} ],
    kw:{
      en:{ t_bills:'pay bill bills rent fee fees electricity internet subscription invoice installment',
           t_calls:'call phone ring book appointment doctor dentist clinic',
           t_work:'report meeting email presentation project deadline client office',
           t_errands:'buy pick drop renew registration car bank post deliver collect return shop',
           t_home:'clean tidy laundry fix repair cook wash dishes room garden ac paint organize' },
      ar:{ t_bills:'دفع ادفع فاتورة فواتير إيجار ايجار رسوم كهرباء انترنت إنترنت اشتراك قسط',
           t_calls:'اتصال اتصل كلم موعد حجز احجز دكتور طبيب عيادة اسنان أسنان',
           t_work:'تقرير اجتماع ايميل إيميل عرض مشروع دوام عميل مكتب',
           t_errands:'شراء اشتري استلام استلم توصيل وصل تجديد جدد سيارة بنك بريد استمارة رخصة',
           t_home:'تنظيف نظف ترتيب رتب غسيل اغسل تصليح صلح إصلاح صيانة طبخ غرفة حديقة مكيف' }
    },
    sug:{
      en:[['Pay the electricity bill','t_bills'],['Pay the rent','t_bills'],['Book a doctor appointment','t_calls'],['Call the plumber','t_calls'],['Renew car registration','t_errands'],['Pick up the kids','t_errands'],['Wash the car','t_errands'],['Clean the AC filters','t_home'],['Do the laundry','t_home'],['Send the weekly report','t_work']],
      ar:[['دفع فاتورة الكهرباء','t_bills'],['دفع الإيجار','t_bills'],['حجز موعد عند الطبيب','t_calls'],['الاتصال بالسبّاك','t_calls'],['تجديد استمارة السيارة','t_errands'],['استلام الأطفال من المدرسة','t_errands'],['غسيل السيارة','t_errands'],['تنظيف فلاتر المكيف','t_home'],['غسيل الملابس','t_home'],['إرسال التقرير الأسبوعي','t_work']]
    }
  },
  packing: {
    e:'🧳', icon:'🧳', qty:true,
    cats:[ {id:'p_docs', e:'🛂'}, {id:'p_clothes', e:'👕'}, {id:'p_toiletries', e:'🪥'}, {id:'p_tech', e:'🔌'}, {id:'p_meds', e:'💊'}, {id:'p_kids', e:'🧸'}, {id:'other', e:'📦'} ],
    kw:{
      en:{ p_docs:'passport id visa ticket tickets license insurance cash card wallet booking',
           p_tech:'charger phone laptop headphones earphones adapter power bank cable camera tablet ipad',
           p_toiletries:'toothbrush toothpaste shampoo soap deodorant razor perfume sunscreen comb towel',
           p_meds:'medicine medicines pills panadol bandage vitamins first aid',
           p_kids:'toys toy diapers stroller wipes bottle',
           p_clothes:'shirt shirts pants trousers jeans dress socks underwear jacket shoes thobe abaya pajamas hat swimsuit clothes sandals' },
      ar:{ p_docs:'جواز هوية تأشيرة فيزا تذكرة تذاكر رخصة تأمين نقود كاش بطاقة محفظة حجز',
           p_tech:'شاحن جوال لابتوب سماعات سماعة محول باور كيبل كاميرا ايباد',
           p_toiletries:'فرشاة معجون شامبو صابون مزيل عطر واقي مشط منشفة',
           p_meds:'دواء أدوية ادوية حبوب بنادول لاصق فيتامين إسعافات',
           p_kids:'ألعاب العاب لعبة حفاضات عربة رضاعة',
           p_clothes:'ملابس قميص بنطلون فستان جوارب شراب جاكيت حذاء جزمة ثوب ثياب عباية بيجامة شماغ غترة نعال' }
    },
    sug:{
      en:[['Passports','p_docs'],['Tickets','p_docs'],['Wallet','p_docs'],['Phone charger','p_tech'],['Power bank','p_tech'],['Toothbrush','p_toiletries'],['Perfume','p_toiletries'],['Pajamas','p_clothes'],['Shoes','p_clothes'],['Medicines','p_meds']],
      ar:[['جوازات السفر','p_docs'],['التذاكر','p_docs'],['المحفظة','p_docs'],['شاحن الجوال','p_tech'],['باور بانك','p_tech'],['فرشاة الأسنان','p_toiletries'],['العطر','p_toiletries'],['البيجامة','p_clothes'],['حذاء','p_clothes'],['الأدوية','p_meds']]
    }
  },
  event: {
    e:'🎉', icon:'🎉', qty:true,
    cats:[ {id:'e_food', e:'🍽️'}, {id:'e_drinks', e:'🥤'}, {id:'e_decor', e:'🎈'}, {id:'e_guests', e:'💌'}, {id:'e_tasks', e:'📋'}, {id:'e_gifts', e:'🎁'}, {id:'other', e:'📦'} ],
    kw:{
      en:{ e_gifts:'gift gifts wrapping present presents',
           e_guests:'invite invites invitation invitations guest guests rsvp',
           e_decor:'balloon balloons decoration decorations flowers lights candles banner tablecloth',
           e_drinks:'juice water coffee tea soda drinks qahwa',
           e_tasks:'book booking clean arrange order pick setup photographer music hall',
           e_food:'cake food dinner lunch rice kabsa sweets dessert pizza sandwiches fruit dates plates cups' },
      ar:{ e_gifts:'هدية هدايا تغليف',
           e_guests:'دعوة دعوات ضيوف ضيف',
           e_decor:'بالونات بالون زينة ورد إضاءة اضاءة شموع شمع طاولة مفرش',
           e_drinks:'عصير ماء مياه قهوة شاي مشروبات',
           e_tasks:'حجز احجز تنظيف ترتيب طلب اطلب تجهيز مصور قاعة',
           e_food:'كيك كيكة أكل اكل طعام عشاء غداء كبسة حلا حلويات بيتزا ساندوتش فواكه تمر صحون أكواب اكواب' }
    },
    sug:{
      en:[['Cake','e_food'],['Dates','e_food'],['Paper plates','e_food'],['Juice','e_drinks'],['Arabic coffee','e_drinks'],['Balloons','e_decor'],['Candles','e_decor'],['Send invitations','e_guests'],['Book the hall','e_tasks'],['Gifts','e_gifts']],
      ar:[['كيك','e_food'],['تمر','e_food'],['صحون ورقية','e_food'],['عصير','e_drinks'],['قهوة عربية','e_drinks'],['بالونات','e_decor'],['شموع','e_decor'],['إرسال الدعوات','e_guests'],['حجز القاعة','e_tasks'],['هدايا','e_gifts']]
    }
  },
  general: { e:'📝', icon:'📝', qty:true, cats:[ {id:'other', e:'📝'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // notes: written notes instead of items to tick, each with its own version history (see app.js "notes")
  notes: { e:'🗒️', icon:'📝', qty:false, notes:true, cats:[ {id:'other', e:'🗒️'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // budget: amounts with a name, added up against an optional limit (see app.js "budgets")
  // spending categories, each with its own fixed chart colour (BUDGET_COLORS in list-logic.js)
  budget: { e:'💰', icon:'💰', qty:false, budget:true,
    cats:[ {id:'b_food', e:'🛒'}, {id:'b_dining', e:'🍽️'}, {id:'b_coffee', e:'☕'}, {id:'b_transport', e:'🚗'}, {id:'b_fuel', e:'⛽'}, {id:'b_car', e:'🔧'}, {id:'b_bills', e:'💡'}, {id:'b_water', e:'🚰'}, {id:'b_rent', e:'🔑'}, {id:'b_phone', e:'📱'}, {id:'b_home', e:'🏠'}, {id:'b_furniture', e:'🛋️'}, {id:'b_helper', e:'🧹'}, {id:'b_laundry', e:'🧺'}, {id:'b_health', e:'💊'}, {id:'b_insurance', e:'🛡️'}, {id:'b_sport', e:'🏋️'}, {id:'b_shopping', e:'🛍️'}, {id:'b_tech', e:'💻'}, {id:'b_clothes', e:'👕'}, {id:'b_care', e:'💇'}, {id:'b_kids', e:'🎒'}, {id:'b_stationery', e:'✏️'}, {id:'b_edu', e:'📚'}, {id:'b_fun', e:'🎉'}, {id:'b_events', e:'🎈'}, {id:'b_travel', e:'✈️'}, {id:'b_hajj', e:'🕋'}, {id:'b_gifts', e:'🎁'}, {id:'b_subs', e:'📺'}, {id:'b_charity', e:'🤲'}, {id:'b_gov', e:'🏛️'}, {id:'b_loans', e:'🏦'}, {id:'b_savings', e:'💰'}, {id:'b_family', e:'👨‍👩‍👧'}, {id:'b_work', e:'💼'}, {id:'b_pets', e:'🐾'}, {id:'other', e:'📦'} ],
    // keywords are checked in this order, so more specific categories come before general ones (e.g. stationery before kids)
    kw:{
      en:{ b_food:'grocer groceries supermarket market vegetables fruit meat bread milk carrefour lulu panda danube tamimi bakery',
           b_stationery:'stationery stationary papershop paper pen pens pencil pencils notebook notebooks printing print photocopy copies ink',
           b_kids:'school schools tuition lesson lessons class classes course courses quran quraan koran coach captain captin capt tutor teacher swimming swim training football karate kids nursery daycare kindergarten uniform',
           b_loans:'loan loans instalment instalments installment installments tabby tamara credit',
           b_coffee:'coffee cafe café latte cappuccino espresso juice starbucks dunkin barns snack snacks sweets dessert desserts chocolate',
           b_dining:'lunch dinner breakfast restaurant pizza burger shawarma takeaway delivery hungerstation jahez albaik mcdonald kfc',
           b_fuel:'fuel petrol gasoline gas\\b diesel aldrees sasco',
           b_transport:'taxi uber careem bus metro train parking toll',
           b_car:'car\\b cars\\b mechanic tyre tyres tire tires carwash',
           b_rent:'rent ejar landlord',
           b_phone:'phone mobile internet wifi stc mobily zain recharge sawa',
           b_insurance:'insurance tawuniya bupa medgulf',
           b_gov:'iqama passport licence license fine\\b fines\\b traffic absher muqeem istimara government',
           b_water:'water\\b nova cylinder',
           b_bills:'bill bills electricity fee fees',
           b_helper:'maid housemaid driver nanny babysitter cleaner',
           b_furniture:'furniture sofa bed mattress ikea homecenter',
           b_laundry:'laundry ironing',
           b_home:'cleaning repair plumber kitchen garden electrician paint',
           b_sport:'gym fitness sport sports padel club protein yoga',
           b_health:'doctor pharmacy medicine clinic hospital dentist vitamins nahdi',
           b_tech:'electronics laptop iphone ipad charger headphones airpods jarir computer',
           b_shopping:'amazon noon mall',
           b_fun:'cinema movie game games park concert',
           b_clothes:'clothes clothing shoes shirt dress abaya thobe jacket trousers jeans socks',
           b_care:'salon haircut barber spa perfume cosmetics makeup skincare shampoo nails',
           b_travel:'trip holiday vacation flight flights airline hotel airbnb booking visa',
           b_hajj:'umrah hajj',
           b_gifts:'gift gifts present presents flowers eidiya',
           b_events:'party parties birthday balloon balloons ballon ballons cake wedding eid\\b decoration decorations occasion',
           b_subs:'subscription subscriptions netflix spotify shahid osn disney youtube icloud membership',
           b_edu:'book books university college exam certificate library udemy coursera',
           b_charity:'charity donation donations donate zakat sadaqah sadaqa mosque',
           b_pets:'pet pets vet kitten puppy litter',
           b_savings:'saving savings invest investment investments stocks shares gold',
           b_family:'family parents allowance mom mum dad mother father',
           b_work:'office business coworking' },
      ar:{ b_food:'مقاضي مقاضى مشتريات بقالة سوبرماركت خضار فواكه لحم خبز حليب مخبز تموينات',
           b_stationery:'قرطاسية قرطاسيه مكتبة مكتبه أقلام اقلام قلم دفتر دفاتر ورق طباعة تصوير',
           b_kids:'مدرسة مدارس دراسة دراسية درس دروس دورة دورات قرآن قران تحفيظ مدرب كابتن معلم معلمة مدرس سباحة تدريب كاراتيه حضانة روضة أطفال اطفال',
           b_loans:'قرض قروض قسط أقساط اقساط تابي تمارا',
           b_coffee:'قهوة قهوه كوفي عصير حلويات سناك شوكولاتة شوكولاته ستاربكس',
           b_dining:'غداء عشاء فطور مطعم بيتزا برجر شاورما توصيل البيك',
           b_fuel:'بنزين وقود ديزل',
           b_transport:'تاكسي أوبر اوبر كريم باص مترو قطار موقف تذكرة',
           b_car:'سيارة سيارات ميكانيكي كفرات إطارات اطارات ورشة',
           b_rent:'إيجار ايجار',
           b_phone:'جوال إنترنت انترنت رصيد باقة اتصالات موبايلي',
           b_insurance:'تأمين تامين',
           b_gov:'إقامة اقامة جواز رخصة مخالفة مخالفات غرامة أبشر ابشر استقدام استمارة',
           b_water:'مويه مياه ماء غاز',
           b_bills:'فاتورة فواتير كهرباء رسوم',
           b_helper:'عاملة خادمة شغالة سائق مربية',
           b_furniture:'أثاث اثاث كنب سرير مفروشات ايكيا',
           b_laundry:'مغسلة غسيل كوي',
           b_home:'تنظيف صيانة سباك مطبخ كهربائي',
           b_sport:'نادي رياضة رياضي جيم بادل لياقة بروتين',
           b_health:'طبيب دكتور صيدلية دواء عيادة مستشفى أسنان اسنان فيتامين',
           b_tech:'إلكترونيات الكترونيات لابتوب جهاز شاحن سماعة سماعات جرير ايفون آيفون',
           b_shopping:'مول',
           b_fun:'سينما فيلم لعبة ألعاب العاب حديقة',
           b_clothes:'ملابس أحذية احذية عباية عباءة ثوب ثياب فستان قميص بنطلون جزمة',
           b_care:'صالون حلاق حلاقة عطر عطور مكياج سبا شامبو',
           b_travel:'رحلة عطلة إجازة اجازة سفر طيران فندق تأشيرة تاشيرة',
           b_hajj:'عمرة حج',
           b_gifts:'هدية هدايا ورد عيدية',
           b_events:'حفلة حفل بالون بالونات عيد كيك كيكة زواج عرس مناسبة زينة',
           b_subs:'اشتراك اشتراكات نتفليكس شاهد سبوتيفاي',
           b_edu:'كتاب كتب جامعة اختبار شهادة',
           b_charity:'صدقة زكاة تبرع تبرعات مسجد خيرية',
           b_pets:'بيطري قطط قطة كلب حيوانات',
           b_savings:'ادخار توفير استثمار أسهم اسهم ذهب',
           b_family:'مصروف والد والدة الوالدين',
           b_work:'مكتب' } },
    sug:{en:[],ar:[]} },
  // split costs: what each person paid, shared equally, and who pays whom to even it out (see app.js "split costs")
  split: { e:'🤝', icon:'🤝', qty:false, budget:true, split:true, cats:null, kw:null, sug:{en:[],ar:[]} },
  // weight tracker: dated weigh-ins against a starting weight and an optional goal (see app.js "weight tracker")
  weight: { e:'scale', icon:'scale', qty:false, weight:true, cats:[ {id:'other', e:'scale'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // collect money: who gives how much, by cash or bank transfer, and who still has to (see app.js "collect money")
  collect: { e:'💵', icon:'💵', qty:false, collect:true, cats:[ {id:'other', e:'💵'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // savings circle (ROSCA): everyone pays the same each round and one person takes the pot (see app.js "savings circle")
  circle: { e:'🪙', icon:'🪙', qty:false, circle:true, cats:[ {id:'other', e:'🪙'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // contacts: people with their details and a picture of their business card (see app.js "contacts")
  contacts: { e:'📇', icon:'📇', qty:false, contacts:true, cats:[ {id:'other', e:'📇'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} },
  // reminders: things to be reminded of at a time, once or again and again (see app.js "reminders")
  reminders: { e:'⏰', icon:'⏰', qty:false, reminders:true, cats:[ {id:'other', e:'⏰'} ], kw:{en:{},ar:{}}, sug:{en:[],ar:[]} }
};
// split costs use the budget's spending categories and the words that guess them
TYPES.split.cats = TYPES.budget.cats; TYPES.split.kw = TYPES.budget.kw;
// the kinds of checklist offered in the list type picker (notebooks and budgets are made from their own + New choice)
export const CHECKLIST_TYPES = Object.keys(TYPES).filter(ty => !TYPES[ty].notes && !TYPES[ty].budget && !TYPES[ty].weight && !TYPES[ty].collect && !TYPES[ty].circle && !TYPES[ty].contacts && !TYPES[ty].reminders);
export const TYPE_IDS = Object.keys(TYPES);

// shopping suggestions (sections come from the shopping keywords)
export const SHOP_SUG = {
  en:[['Milk','dairy'],['Bread','bakery'],['Eggs','dairy'],['Rice','pantry'],['Chicken','meat'],['Tomatoes','produce'],['Onions','produce'],['Water','drinks'],['Laban','dairy'],['Dates','produce'],['Tea','pantry'],['Tissues','household']],
  ar:[['حليب','dairy'],['خبز','bakery'],['بيض','dairy'],['رز','pantry'],['دجاج','meat'],['طماطم','produce'],['بصل','produce'],['ماء','drinks'],['لبن','dairy'],['تمر','produce'],['شاي','pantry'],['مناديل','household']]
};

// the words that change with the list type (type_*, cat_*, summary_* …) are texts like any other: see translations.js

// v109: a digital bathroom scale has no emoji, so the weight tracker's icon is stored as "scale" and drawn as this
// picture wherever icons show (iconEl in app.js); plain text (notifications, emails) uses the nearest emoji instead.
export const SCALE = 'scale';
export const SCALE_SVG = '<svg class="ic-scale" viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true">'
  + '<rect x="2.5" y="3.5" width="27" height="26" rx="7" fill="#eef2f7" stroke="#7d8fa3" stroke-width="1.6"/>'
  + '<rect x="7.5" y="7.5" width="17" height="8" rx="2.2" fill="#1e293b"/>'
  + '<path d="M10.5 9.6h2.4M10.5 13.4h2.4M10.2 9.9v3.2M13.2 9.9v3.2M15.6 9.6h2.4M15.6 11.5h2.4M15.6 13.4h2.4M18.3 9.9v1.4M15.3 11.8v1.4" stroke="#4ade80" stroke-width="1.1" stroke-linecap="round"/>'
  + '<circle cx="21.4" cy="13.3" r=".75" fill="#4ade80"/>'
  + '<path d="M9 24.5h3.5M19.5 24.5H23" stroke="#a7b4c2" stroke-width="2" stroke-linecap="round"/></svg>';
export const iconText = e => e === SCALE ? '⚖️' : (e || '');
