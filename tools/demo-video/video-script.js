// What the demo video shows and says, in English and Arabic.
// Each step: caption title + line (left of the phone) and the narration the site speaks (about/index.html CUES).
// The app actions for each step are in record-video.js.

export const PEOPLE = {
  en: { me: 'Sara Ali', meEmail: 'sara@example.com', other: 'Omar Haddad', otherEmail: 'omar@example.com' },
  ar: { me: 'سارة علي', meEmail: 'sara@example.com', other: 'عمر حداد', otherEmail: 'omar@example.com' },
};

export const CONTENT = {
  en: {
    list: 'Groceries',
    items: ['2 milk - full fat', 'eggs - free range', 'bread', 'tomatoes', 'chicken'],
    tick: ['Bread', 'Tomatoes'],
    notebook: 'Trip ideas', notebookDesc: 'Our summer holiday',
    noteTitle: 'Packing list', noteBody: 'Passports\nSun cream\nPhone chargers',
    otherAdds: '\nSwimsuits\nCamera',
    otherNote: 'Beach day', otherNoteBody: 'Towels\nSnacks\nUmbrella',
    budget: 'December spending', budgetLimit: '500', budgetCurrency: 'SAR',
    spend: ['Coffee 12.5', 'Cinema tickets 45', 'Groceries 230'],
    homeSearch: 'milk',
  },
  ar: {
    list: 'المقاضي',
    items: ['حليب ٢ - كامل الدسم', 'بيض', 'خبز', 'طماطم', 'دجاج'],
    tick: ['خبز', 'طماطم'],
    notebook: 'أفكار الرحلة', notebookDesc: 'إجازة الصيف',
    noteTitle: 'أغراض السفر', noteBody: 'جوازات السفر\nواقي الشمس\nشواحن الجوالات',
    otherAdds: '\nملابس السباحة\nالكاميرا',
    otherNote: 'يوم البحر', otherNoteBody: 'مناشف\nوجبات خفيفة\nمظلة',
    budget: 'مصاريف ديسمبر', budgetLimit: '٥٠٠', budgetCurrency: 'ر.س',
    spend: ['قهوة ١٢٫٥', 'تذاكر السينما ٤٥', 'مقاضي ٢٣٠'],
    homeSearch: 'حليب',
  },
};

export const BRAND = { en: 'TICKWISE', ar: 'تيك وايز' };
export const STEP_OF = { en: (i, n) => `STEP ${i} OF ${n}`, ar: (i, n) => `الخطوة ${i} من ${n}` };

// id, then [title, line, narration] per language
export const STEPS = [
  { id: 'intro',
    en: ['Lists and notes you share with the people you choose', 'Shopping, to-dos, packing, events — notebooks with full history, and budgets.', 'Meet Tickwise. Lists, notebooks and budgets you share with the people you choose.'],
    ar: ['قوائم وملاحظات تشاركها مع من تختار', 'تسوق، مهام، تجهيز سفر، مناسبات — ودفاتر ملاحظات بسجلها الكامل، وميزانيات.', 'هذي «تيك وايز». قوائم ودفاتر ملاحظات وميزانيات تشاركها مع اللي تختارهم.'] },
  { id: 'start',
    en: ['Everything at a glance', 'The welcome screen shows what it can do. Sign up, tick “I agree” to the short terms, and you’re in.', 'Everything it does is right there on the welcome screen. Tap Get started, and you’re in.'],
    ar: ['كل شيء من أول شاشة', 'شاشة الترحيب تعرض كل الميزات. سجّل، وعلّم «أوافق» على الشروط القصيرة، وتكون جاهزًا.', 'كل مميزاته تشوفها من أول شاشة. اضغط «ابدأ الآن»، وتكون جاهز.'] },
  { id: 'add',
    en: ['Add items in seconds', 'Type “2 milk - full fat” — the quantity and the description are picked up for you.', 'Add things the way you’d say them. Two milk, full fat. It sorts out the rest.'],
    ar: ['أضف الأغراض بثوانٍ', 'اكتب «حليب ٢ - كامل الدسم» — الكمية والوصف يُفهمان تلقائيًا.', 'اكتب الغرض مثل ما تقوله: حليب اثنين، كامل الدسم. والباقي عليه.'] },
  { id: 'tick',
    en: ['Tick things off', 'Items sort into sections. Tap to tick — everyone sees it live.', 'Items sort into sections by themselves. Tick them off as you go, and everyone sees it straight away.'],
    ar: ['علّم على ما أنجزته', 'الأغراض تترتب في أقسام. اضغط لتعلّم — والجميع يرى ذلك فورًا.', 'ويرتّبها في أقسام. علّم على اللي خلّصته، واللي تشاركهم يشوفونه على طول.'] },
  { id: 'history',
    en: ['Everything you finish is saved', 'History fills itself. Repeat a past list in one tap.', 'Everything you finish is saved in History, so nothing gets lost.'],
    ar: ['كل ما تنجزه محفوظ', 'السجل يمتلئ وحده. كرّر قائمة سابقة بلمسة.', 'وكل اللي تخلّصه ينحفظ في السجل، فما يضيع شي.'] },
  { id: 'new',
    en: ['One + New button', 'Make a list to tick off — shopping, to-do, packing or event — a notebook to write in, or a budget.', 'One New button makes everything. A list to tick off, a notebook to write in, or a budget.'],
    ar: ['زر «+ جديد» واحد', 'أنشئ قائمة تعلّم عليها — تسوق أو مهام أو سفر أو مناسبة — أو دفترًا تكتب فيه، أو ميزانية.', 'زر «جديد» واحد لكل شي: قائمة تعلّم عليها، أو دفتر تكتب فيه، أو ميزانية.'] },
  { id: 'notebook',
    en: ['Notebooks for what you write', 'Recipes, trip plans, meeting notes — each note saves itself as you type.', 'Notebooks hold the notes you write together, like a packing list for your next trip. Each note saves itself as you type.'],
    ar: ['دفاتر لكل ما تكتبه', 'وصفات، خطط سفر، ملاحظات اجتماعات — والملاحظة تُحفظ وأنت تكتب.', 'الدفتر يجمع الملاحظات اللي تكتبونها مع بعض، مثل أغراض السفر. وكل ملاحظة تنحفظ وأنت تكتب.'] },
  { id: 'budget',
    en: ['Budgets add it up', 'Set a limit and add what you spend. See the % spent, the days left — and a warning when you spend too fast.', 'Budgets add up what you spend. Set a limit, and it shows how much is left, and warns you if you spend too fast.'],
    ar: ['الميزانية تجمعها لك', 'ضع حدًا وأضف ما تصرفه. شاهد نسبة الصرف والأيام الباقية — وتنبيهًا إذا صرفت بسرعة.', 'والميزانية تجمع لك مصاريفك. حط لها حد، وتقول لك كم باقي، وتنبهك إذا صرفت بسرعة.'] },
  { id: 'home',
    en: ['Everything on My space', 'All your lists, notebooks and budgets on one page, with the day each was made. Search what’s inside, too.', 'My space shows everything on one page. Search any list, and even what’s inside.'],
    ar: ['كل شيء في «مساحتي»', 'كل قوائمك ودفاترك وميزانياتك في صفحة واحدة، مع تاريخ إنشاء كل منها. وابحث فيما بداخلها أيضًا.', 'و«مساحتي» تعرض كل شي في صفحة وحدة. ابحث بأي قائمة، وحتى باللي داخلها.'] },
  { id: 'share',
    en: ['Share each one', 'Add someone by email, choose View or Edit for each list, notebook and budget — or Remove them in one tap.', 'Share each list, notebook or budget with whoever you like, and decide who can edit, and who can just look.'],
    ar: ['شارك كل واحدة', 'أضف الشخص ببريده، واختر «عرض» أو «تعديل» لكل قائمة ودفتر وميزانية — أو أزله بلمسة.', 'شارك كل قائمة أو دفتر أو ميزانية مع اللي تبي، وحدّد مين يعدّل، ومين يشوف بس.'] },
  { id: 'live',
    en: ['Changes arrive live', 'Omar adds to the note on his phone — it updates on yours straight away.', 'When Omar adds to the note on his phone, it updates on yours straight away.'],
    ar: ['التغييرات تصل فورًا', 'عمر يضيف على الملاحظة من جواله — وتتحدّث عندك على طول.', 'ولما يضيف عمر على الملاحظة من جواله، تتحدّث عندك على طول.'] },
  { id: 'bell',
    en: ['Never miss a change', 'The bell shows what others added, ticked off or wrote. Tap one to open it.', 'And the bell tells you what others changed. Tap one to go straight to it.'],
    ar: ['لا يفوتك أي تغيير', 'الجرس يعرض ما أضافه الآخرون أو شطبوه أو كتبوه. اضغط على أي واحد لتفتحه.', 'والجرس يقول لك وش غيّر الباقين. اضغط عليه ويوديك له على طول.'] },
  { id: 'versions',
    en: ['Every version is kept', 'Open History on a note to see who changed what — and bring back any earlier version.', 'Every change is kept. See who changed what, and bring back any earlier version.'],
    ar: ['كل نسخة محفوظة', 'افتح «السجل» في الملاحظة لترى من غيّر ماذا — واسترجع أي نسخة سابقة.', 'كل تعديل محفوظ. شوف مين غيّر وش، ورجّع أي نسخة قديمة.'] },
  { id: 'lang',
    en: ['Arabic or English', 'Tap your name to switch the whole app — right-to-left included.', 'It speaks Arabic and English, too.'],
    ar: ['عربي أو إنجليزي', 'اضغط على اسمك لتبديل لغة التطبيق كله.', 'ويدعم العربي والإنجليزي.'] },
  { id: 'theme',
    en: ['Pick your colour', 'Tap your name, then App colour: ten colours, from Ocean to Cocoa.', 'And pick the colour you like, from ten to choose from.'],
    ar: ['اختر لونك', 'اضغط اسمك، ثم «لون التطبيق»: عشرة ألوان، من الأزرق إلى البني.', 'واختر اللون اللي يعجبك، من عشرة ألوان.'] },
  { id: 'outro',
    en: ['Free. Give it a try.', 'sharedlists.azurewebsites.net', 'It’s free. Give it a try!'],
    ar: ['مجاني. جرّبه الآن', 'sharedlists.azurewebsites.net', 'وهو مجاني. جرّبه الحين!'] },
];
