// The slides (about/slides), in English and Arabic. render-slides.js turns each one into a 1600x900 JPG.
// Kinds: title, cards, solution, features, built, quality, part, step (text + 1 or 2 phone shots), faq, end.
// Phone shots come from tools/slides/shots/<lang>/<name>.png (made by take-screenshots.js); "en:items" picks a language.
// **bold** is allowed in text.

export const TESTS = { total: 0, passed: 0, failed: 0 }; // filled in by render-slides.js from tools/slides/test-counts.json

export const SLIDES = [
  { kind: 'title', shots: ['welcome'],
    en: { kicker: 'December 2026', h: 'Tickwise', p: 'Lists, notebooks and budgets you share with the people you choose — what it is, why it matters, and how to use it.', pills: ['Business overview', 'User guide'] },
    ar: { kicker: 'ديسمبر ٢٠٢٦', h: 'تيك وايز', p: 'قوائم ودفاتر ملاحظات وميزانيات تشاركها مع من تختار — ما هي، ولماذا تهم، وكيف تستخدمها.', pills: ['نظرة عامة', 'دليل الاستخدام'] } },

  { kind: 'cards', cols: 4,
    en: { kicker: 'The problem', h: 'Shared lists and notes today are scattered', cards: [
      ['chat', 'Lists live in chat', 'Requests and to-dos arrive as separate messages through the day and get buried before anyone acts on them.'],
      ['people', 'Done twice, or not at all', 'Two people buy the same thing or do the same job, while what was actually needed is forgotten.'],
      ['note', 'Notes go missing', 'A plan is written in one place and changed in another. Nobody knows which version is right, or what it said before.'],
      ['lock', 'All or nothing', 'A shared note shows everything to everyone — there is no way to share one list and keep another private.'] ] },
    ar: { kicker: 'المشكلة', h: 'القوائم والملاحظات المشتركة اليوم مبعثرة', cards: [
      ['chat', 'القوائم في المحادثات', 'الطلبات والمهام تصل رسائل متفرقة طوال اليوم، وتضيع قبل أن ينفذها أحد.'],
      ['people', 'تُنجز مرتين أو لا تُنجز', 'شخصان يشتريان الشيء نفسه أو يقومان بالعمل نفسه، وما كان مطلوبًا فعلًا يُنسى.'],
      ['note', 'الملاحظات تضيع', 'خطة تُكتب في مكان وتُعدّل في آخر. لا أحد يعرف أي نسخة هي الصحيحة، ولا ماذا كانت قبل.'],
      ['lock', 'كل شيء أو لا شيء', 'الملاحظة المشتركة تُظهر كل شيء للجميع — لا يمكنك مشاركة قائمة وإبقاء أخرى خاصة.'] ] } },

  { kind: 'solution', shots: ['notebook'],
    en: { kicker: 'The solution', h: 'Live lists and notebooks, shared one by one', p: 'Make a list for anything — shopping, to-dos, packing or an event — or a notebook for what you write. Share each one with the people who need it. Everyone sees each change on their phone right away.',
      bullets: ['Opens in any phone browser — nothing to install from a store', 'One **+ New** button: a list to tick off, a notebook to write in, or a budget that adds up what you spend', 'Every note keeps its history: who changed what, and every earlier version', 'You choose who can view or edit each list and notebook', 'A 🔔 bell shows what others added, ticked off or wrote', 'Arabic and English, on any phone'] },
    ar: { kicker: 'الحل', h: 'قوائم ودفاتر حيّة، تشاركها واحدة واحدة', p: 'أنشئ قائمة لأي شيء — تسوق أو مهام أو تجهيز سفر أو مناسبة — أو دفترًا لما تكتبه. شارك كل واحدة مع من يحتاجها، والجميع يرى كل تغيير على جواله فورًا.',
      bullets: ['يفتح في متصفح أي جوال — بدون تثبيت من متجر', 'زر **«+ جديد»** واحد: قائمة تعلّم عليها، أو دفتر تكتب فيه، أو ميزانية تجمع ما تصرفه', 'كل ملاحظة تحتفظ بسجلها: من غيّر ماذا، وكل نسخة سابقة', 'تختار من يرى أو يعدّل كل قائمة وكل دفتر', 'جرس 🔔 يعرض ما أضافه الآخرون أو شطبوه أو كتبوه', 'عربي وإنجليزي، على أي جوال'] } },

  { kind: 'cards', cols: 2,
    en: { kicker: 'What you gain', h: 'Less forgetting, less repeating, nothing lost', cards: [
      ['check', 'Nothing forgotten', 'Add things the moment you think of them, from wherever you are.'],
      ['people', 'Everyone in sync', 'A tick or an edit on one phone shows on every other phone instantly.'],
      ['lock', 'The right people only', 'Each list and notebook goes only to the people you pick, as view or edit.'],
      ['clock', 'Nothing lost', 'Finished items are saved by day, and every version of every note can be brought back.'] ] },
    ar: { kicker: 'ما تكسبه', h: 'نسيان أقل، تكرار أقل، ولا شيء يضيع', cards: [
      ['check', 'لا شيء يُنسى', 'أضف الأشياء لحظة تتذكرها، من أي مكان.'],
      ['people', 'الجميع على اطلاع', 'التعليم أو التعديل على جوال يظهر فورًا على كل الجوالات.'],
      ['lock', 'الأشخاص المناسبون فقط', 'كل قائمة وكل دفتر يصل فقط لمن تختارهم، عرضًا أو تعديلًا.'],
      ['clock', 'لا شيء يضيع', 'ما تنجزه يُحفظ حسب اليوم، وكل نسخة من كل ملاحظة يمكن استرجاعها.'] ] } },

  { kind: 'features',
    en: { kicker: 'Features at a glance', h: 'Ten things the app does for you', cards: [
      ['bell', 'Live sync & alerts', 'Changes reach every phone in seconds; the bell shows what others did.'],
      ['list', 'Lists of every kind', 'Shopping, to-do, packing and events, each with its own sections.'],
      ['book', 'Shared notebooks', 'Notes you write together: plans, recipes, minutes.'],
      ['clock', 'Version history', 'Who changed a note, what changed, and restore any version.'],
      ['wallet', 'Budgets', 'Amounts against a limit: % spent, green to red, a note if you spend too fast.'],
      ['check', 'Tick-off & history', 'Big tick targets; what you finish is saved by day.'],
      ['lock', 'Share each one', 'None, View or Edit for each person, on each list, notebook and budget.'],
      ['search', 'My space & search', 'Everything on one page, with dates; search names and what’s inside.'],
      ['globe', 'Arabic & English', 'Full right-to-left layout and Arabic input.'],
      ['cloud', 'Opens instantly', 'Opens at once from your phone, works with no signal, syncs later.'] ] },
    ar: { kicker: 'الميزات باختصار', h: 'عشرة أشياء يقوم بها التطبيق لك', cards: [
      ['bell', 'مزامنة فورية وتنبيهات', 'التغييرات تصل كل الجوالات خلال ثوانٍ، والجرس يعرض ما فعله الآخرون.'],
      ['list', 'قوائم لكل شيء', 'تسوق، مهام، تجهيز سفر ومناسبات، لكل نوع أقسامه.'],
      ['book', 'دفاتر ملاحظات مشتركة', 'ملاحظات تكتبونها معًا: خطط، وصفات، محاضر.'],
      ['clock', 'سجل النسخ', 'من غيّر الملاحظة وماذا تغيّر، واسترجع أي نسخة.'],
      ['wallet', 'الميزانيات', 'مبالغ تُقارن بحدّك: نسبة الصرف، من الأخضر للأحمر، وتنبيه إذا أسرعت.'],
      ['check', 'الإنجاز والسجل', 'أزرار كبيرة للتعليم، وما تنجزه يُحفظ حسب اليوم.'],
      ['lock', 'شارك كل واحدة', 'لا شيء أو عرض أو تعديل لكل شخص، على كل قائمة ودفتر وميزانية.'],
      ['search', 'مساحتي والبحث', 'كل شيء في صفحة واحدة مع التواريخ، وابحث في الأسماء وما بداخلها.'],
      ['globe', 'عربي وإنجليزي', 'واجهة كاملة من اليمين لليسار وكتابة بالعربي.'],
      ['cloud', 'يفتح فورًا', 'يفتح فورًا من جوالك، ويعمل بلا شبكة، ويتزامن لاحقًا.'] ] } },

  { kind: 'built',
    en: { kicker: 'How it is built', h: 'A simple, low-cost web app on Azure', boxes: [
      ['people', 'Everyone’s phones', 'Any browser on iPhone or Android, added to the home screen.'],
      ['globe', 'Azure App Service', 'An ASP.NET Core (.NET 10) server sends the app and checks every change. Live updates over SignalR.'],
      ['db', 'Azure SQL Database', 'Accounts, lists, notes, budgets and every note version, kept in Sweden Central.'] ],
      notes: [
      ['lock', 'Private by design.', 'The server checks every read and every change: only the owner and the people it is shared with can open a list or notebook.'],
      ['cloud', 'Opens instantly, works offline.', 'The app and each list stay on the phone, so it opens at once while the server wakes; changes wait and sync when back online.'],
      ['star', 'Low running cost.', 'The free App Service plan and the Azure SQL free offer cover everyday use; a small scheduled ping keeps the server awake.'] ] },
    ar: { kicker: 'كيف بُني', h: 'تطبيق ويب بسيط وقليل التكلفة على Azure', boxes: [
      ['people', 'جوالات الجميع', 'أي متصفح على آيفون أو أندرويد، مضاف إلى الشاشة الرئيسية.'],
      ['globe', 'Azure App Service', 'خادم ASP.NET Core (‏.NET 10) يقدّم التطبيق ويتحقق من كل تغيير، مع تحديثات فورية عبر SignalR.'],
      ['db', 'Azure SQL Database', 'الحسابات والقوائم والملاحظات والميزانيات وكل نسخة من الملاحظات، محفوظة في منطقة السويد.'] ],
      notes: [
      ['lock', 'الخصوصية من الأساس.', 'الخادم يتحقق من كل قراءة وكل تغيير: لا يفتح القائمة أو الدفتر إلا صاحبه ومن شاركه معهم.'],
      ['cloud', 'يفتح فورًا ويعمل بدون إنترنت.', 'التطبيق وكل قائمة يبقيان على الجوال، فيفتح فورًا بينما يستيقظ الخادم، والتغييرات تنتظر وتتزامن عند عودة الاتصال.'],
      ['star', 'تكلفة تشغيل منخفضة.', 'خطة App Service المجانية وعرض Azure SQL المجاني يكفيان للاستخدام اليومي، وتنبيه صغير مجدول يبقي الخادم مستيقظًا.'] ] } },

  { kind: 'quality',
    en: { kicker: 'Quality', h: 'Tested on every change', labels: ['automated checks', 'passed in the latest run', 'failed'],
      p: 'Every pull request runs the app-logic tests, the server tests, and browser tests that use the real app: signing up and agreeing to the terms, adding and ticking items, the + New menu, notebooks, budgets and their warnings, My space, creation dates, sharing, a note edited from two phones, notifications, restoring versions, and Arabic. Installing on a real phone is checked by hand.' },
    ar: { kicker: 'الجودة', h: 'يُختبر مع كل تغيير', labels: ['فحص تلقائي', 'نجح في آخر تشغيل', 'فشل'],
      p: 'كل طلب دمج يشغّل اختبارات منطق التطبيق واختبارات الخادم واختبارات متصفح تستخدم التطبيق الحقيقي: التسجيل والموافقة على الشروط، إضافة الأغراض والتعليم عليها، قائمة «+ جديد»، الدفاتر، الميزانيات وتنبيهاتها، «مساحتي»، تواريخ الإنشاء، المشاركة، ملاحظة تُعدّل من جوالين، الإشعارات، استرجاع النسخ، والعربية. أما التثبيت على جوال حقيقي فيُفحص يدويًا.' } },

  { kind: 'part',
    en: { kicker: 'Part 2', h: 'User guide', p: 'Fourteen steps, from signing up to notebooks with full history, budgets, My space and notifications.' },
    ar: { kicker: 'الجزء الثاني', h: 'دليل الاستخدام', p: 'أربع عشرة خطوة، من التسجيل إلى دفاتر الملاحظات بسجلها الكامل والميزانيات و«مساحتي» والإشعارات.' } },

  { kind: 'step', shots: ['welcome', 'signup'],
    en: { kicker: 'Step 1 · Get started', h: 'Open the app and sign up', ol: ['Open **sharedlists.azurewebsites.net** on your phone.', 'Tap Share › **Add to Home Screen** (or **Install app** in your menu) so it opens like an app.', 'The short welcome screen sums it up — tap **Get started** (or **I already have an account**).', 'Enter your name, email and a password (6+ characters) twice, tick **I agree** to the Terms of use and Privacy note, then tap **Register**.'],
      note: 'The links open the short terms in a new tab, so the form stays filled in. If something is missing, a red box above the button says what and marks the field. Already registered? Tap **Sign in**.' },
    ar: { kicker: 'الخطوة ١ · البداية', h: 'افتح التطبيق وسجّل', ol: ['افتح **sharedlists.azurewebsites.net** على جوالك.', 'اضغط مشاركة › **إضافة إلى الشاشة الرئيسية** (أو **تثبيت التطبيق** من قائمتك) ليفتح كتطبيق.', 'شاشة الترحيب القصيرة تلخّص التطبيق — اضغط **ابدأ الآن — مجانًا**.', 'اكتب اسمك وبريدك وكلمة مرور (٦ أحرف أو أكثر) مرتين، وعلّم **أوافق** على شروط الاستخدام وملاحظة الخصوصية، ثم اضغط **تسجيل**.'],
      note: 'الرابطان يفتحان الشروط القصيرة في تبويب جديد، فيبقى النموذج كما هو. وإذا نقص شيء، يوضح مربع أحمر فوق الزر ما المطلوب ويحدد الحقل. مسجّل من قبل؟ اضغط **تسجيل الدخول**.' } },

  { kind: 'step', shots: ['empty', 'items'],
    en: { kicker: 'Step 2 · Add items', h: 'Add what you need', ol: ['A new account starts empty: tap **+ Create a list, notebook or budget**, then **List**, name it and tap **Create**.', 'Type in the bar at the bottom and tap **Add** — a number first or last is the quantity: “2 milk” or “milk 2”.', 'Add a description after a dash: “2 milk - full fat”.', 'Tap an item to edit its name, description or section; use − and + for quantity.'],
      note: 'Items sort into sections by themselves, each in its own colour; the rail on the side jumps to a section. Each item shows the day it was added.' },
    ar: { kicker: 'الخطوة ٢ · إضافة الأغراض', h: 'أضف ما تحتاجه', ol: ['الحساب الجديد يبدأ فارغًا: اضغط **«+ أنشئ قائمة أو دفترًا أو ميزانية»** ثم **قائمة**، وسمّها واضغط **إنشاء**.', 'اكتب في الشريط بالأسفل واضغط **إضافة** — الرقم في البداية أو النهاية هو الكمية: «حليب ٢» أو «٢ حليب».', 'أضف وصفًا بعد شرطة: «حليب ٢ - كامل الدسم».', 'اضغط على الغرض لتعديل اسمه أو وصفه أو قسمه، واستخدم − و+ للكمية.'],
      note: 'الأغراض تترتب في أقسام تلقائيًا، لكل قسم لونه، والشريط الجانبي ينقلك إلى أي قسم. وكل غرض يعرض تاريخ إضافته.' } },

  { kind: 'step', shots: ['tick'],
    en: { kicker: 'Step 3 · Tick off', h: 'Tick things off as they’re done', ol: ['Tap **Shop** at the top right — it’s **Do**, **Pack** or **Prepare** on other list types.', 'Tap an item to tick it.', 'The bar under the tabs shows how much of the list is done.', 'Everyone the list is shared with sees the ticks live.'],
      note: 'Ticked items clear themselves the next day; they are already saved in History.' },
    ar: { kicker: 'الخطوة ٣ · الإنجاز', h: 'علّم على ما أنجزته', ol: ['اضغط **التسوق** في الأعلى — وفي الأنواع الأخرى **إنجاز** أو **تجهيز** أو **تحضير**.', 'اضغط على الغرض لتعلّم عليه.', 'الشريط تحت التبويبات يوضح كم أُنجز من القائمة.', 'كل من تشاركه القائمة يرى التعليم مباشرة.'],
      note: 'الأغراض المعلَّمة تختفي في اليوم التالي، وهي محفوظة في السجل.' } },

  { kind: 'step', shots: ['history'],
    en: { kicker: 'Step 4 · History', h: 'Everything you finish is saved', ol: ['Tap **History** to see past days, newest first.', 'Each day’s ticked items are grouped, with who ticked them.', 'Tap **+ Add** to put one item back on the list.', 'Tap **Add all items** to repeat a whole day.'],
      note: 'The top tiles show how often you used the list, this month’s count and the most-added item.' },
    ar: { kicker: 'الخطوة ٤ · السجل', h: 'كل ما تنجزه محفوظ', ol: ['اضغط **السجل** لترى الأيام السابقة، الأحدث أولًا.', 'أغراض كل يوم مجمّعة، مع من علّم عليها.', 'اضغط **+ إضافة** لإرجاع غرض إلى القائمة.', 'اضغط **أضف كل الأغراض** لتكرار يوم كامل.'],
      note: 'المربعات في الأعلى تعرض عدد مرات الاستخدام، وعدد هذا الشهر، والغرض الأكثر إضافة.' } },

  { kind: 'step', shots: ['newmenu', 'newlist'],
    en: { kicker: 'Step 5 · + New', h: 'One button for every list', ol: ['Tap **+ New** on My space — or **+** at the top of an open list — then **List**.', 'Pick a type: **Shopping**, **To-do**, **Packing** or **Event**.', 'Type a name and an optional description, pick an icon, tap **Create**.', 'Each type brings its own sections and suggestions — chores, calls and bills for a to-do list, for example.'],
      note: 'Change a list’s type, name, icon or description any time with ✎. The same menu makes a **Notebook** (step 6) or a **Budget** (step 8).' },
    ar: { kicker: 'الخطوة ٥ · «+ جديد»', h: 'زر واحد لكل قائمة', ol: ['اضغط **«+ جديد»** في «مساحتي» — أو **+** أعلى القائمة المفتوحة — ثم **قائمة**.', 'اختر النوع: **تسوق** أو **مهام** أو **تجهيز سفر** أو **مناسبة**.', 'اكتب اسمًا ووصفًا اختياريًا، واختر أيقونة، ثم اضغط **إنشاء**.', 'لكل نوع أقسامه واقتراحاته — أعمال المنزل والمكالمات والفواتير لقائمة المهام مثلًا.'],
      note: 'غيّر نوع القائمة أو اسمها أو أيقونتها أو وصفها في أي وقت من ✎. والقائمة نفسها تنشئ **دفتر ملاحظات** (الخطوة ٦) أو **ميزانية** (الخطوة ٨).' } },

  { kind: 'step', shots: ['notebook', 'note'],
    en: { kicker: 'Step 6 · Notebooks', h: 'Write notes in a notebook', ol: ['Tap **+ New**, then **Notebook**; name it and tap **Create**.', 'Tap **+ New note**, type a title, then the text.', 'It saves itself as you type — **Saved** shows at the top.', 'Each note in a notebook needs its own title, and your lists and notebooks each need their own name.'],
      note: 'Each note card shows who changed it last — their initials, name and when. Anyone you give **Edit** can write in the notebook; **View** lets them read it.' },
    ar: { kicker: 'الخطوة ٦ · دفاتر الملاحظات', h: 'اكتب ملاحظاتك في دفتر', ol: ['اضغط **«+ جديد»** ثم **دفتر ملاحظات**، وسمّه واضغط **إنشاء**.', 'اضغط **«+ ملاحظة جديدة»**، واكتب عنوانًا ثم النص.', 'تُحفظ وأنت تكتب — تظهر **تم الحفظ** في الأعلى.', 'لكل ملاحظة في الدفتر عنوان خاص بها، ولكل قائمة ودفتر لديك اسم خاص به.'],
      note: 'كل بطاقة ملاحظة تعرض آخر من عدّلها — الأحرف الأولى من اسمه واسمه ومتى. من تعطيه **تعديل** يكتب في الدفتر، و**عرض** يتيح له القراءة.' } },

  { kind: 'step', shots: ['versions', 'changes'],
    en: { kicker: 'Step 7 · Note history', h: 'See every version, bring any back', ol: ['Open a note and tap **History**.', 'Each version shows who saved it and when.', 'Tap one: **Changes** marks what was added or removed; **Full text** shows it whole.', 'Tap **Restore this version** to bring it back — the restore is saved as a new version, so nothing is lost.'],
      note: 'The notebook’s **History** tab lists who created, changed, restored or deleted each note.' },
    ar: { kicker: 'الخطوة ٧ · سجل الملاحظة', h: 'شاهد كل نسخة واسترجع أيًا منها', ol: ['افتح الملاحظة واضغط **السجل**.', 'كل نسخة تعرض من حفظها ومتى.', 'اضغط على نسخة: **التغييرات** تبيّن ما أُضيف أو حُذف، و**النص الكامل** يعرضها كاملة.', 'اضغط **استعادة هذه النسخة** لإعادتها — والاسترجاع نفسه يُحفظ كنسخة جديدة، فلا يضيع شيء.'],
      note: 'تبويب **السجل** في الدفتر يعرض من أنشأ أو غيّر أو استرجع أو حذف كل ملاحظة.' } },

  { kind: 'step', shots: ['newbudget', 'budget'],
    en: { kicker: 'Step 8 · Budgets', h: 'Add up what you spend', ol: ['Tap **+ New**, then **Budget**. Give it a name and, if you like, a **limit** and a **currency**.', 'Type what it was for and the amount — “Coffee 12.5” in one go works too — and tap **Add**.', 'The top shows what you spent, what’s left, **58% spent** and the days left in the month.', 'The bar is green, turns orange from 70% — or when you spend faster than the month goes by — and red from 90%. A note says if you’re on track, and how much a day keeps you within the limit.'],
      note: 'Tap an amount to change or delete it. At the end of the month tap **Start a new month**: the amounts are kept in **History** with their total, and the budget starts again from 0.' },
    ar: { kicker: 'الخطوة ٨ · الميزانيات', h: 'اجمع ما تصرفه', ol: ['اضغط **«+ جديد»** ثم **ميزانية**. سمِّها، ويمكنك وضع **حد** و**عملة**.', 'اكتب على ماذا صرفت والمبلغ — «قهوة ١٢٫٥» دفعة واحدة تعمل أيضًا — واضغط **إضافة**.', 'يظهر في الأعلى ما صرفته والمتبقي و**تم صرف ٥٨٪** والأيام الباقية في الشهر.', 'الشريط أخضر، ويصبح برتقاليًا من ٧٠٪ — أو إذا صرفت أسرع من مرور الشهر — وأحمر من ٩٠٪. وتخبرك ملاحظة إن كنت ضمن المعدل، وكم تصرف في اليوم لتبقى ضمن الحد.'],
      note: 'اضغط على أي مبلغ لتعديله أو حذفه. وفي نهاية الشهر اضغط **ابدأ شهرًا جديدًا**: تُحفظ المبالغ في **السجل** مع مجموعها، وتبدأ الميزانية من صفر.' } },

  { kind: 'step', shots: ['home', 'home-search'],
    en: { kicker: 'Step 9 · My space', h: 'Everything you have, on one page', ol: ['The app opens on **My space**: every list, notebook and budget, with its progress and who it’s shared with.', 'Each row shows the day it was created — so do items, amounts and notes.', 'Tap **Lists**, **Notebooks**, **Budgets** or **Shared with you** to see one kind.', 'Type in the search box to find a name or anything inside — an item or a note.'],
      note: 'Tap a row to open it, or **⋯** to edit it. From an open list, tap **‹** at the top to come back. With more than 20, Previous and Next page through them.' },
    ar: { kicker: 'الخطوة ٩ · مساحتي', h: 'كل ما لديك في صفحة واحدة', ol: ['يفتح التطبيق على **«مساحتي»**: كل قائمة ودفتر وميزانية، مع تقدّمها ومن تشاركها معهم.', 'كل صف يعرض تاريخ إنشائه — وكذلك الأغراض والمبالغ والملاحظات.', 'اضغط **القوائم** أو **الدفاتر** أو **الميزانيات** أو **مشتركة معك** لترى نوعًا واحدًا.', 'اكتب في مربع البحث لتجد اسمًا أو أي شيء بداخلها — غرضًا أو ملاحظة.'],
      note: 'اضغط على الصف لفتحه، أو **⋯** لتعديله. ومن القائمة المفتوحة اضغط **‹** في الأعلى للعودة. وإذا زادت عن ٢٠ تتنقل بينها بالسابق والتالي.' } },

  { kind: 'step', shots: ['share', 'share-access'],
    en: { kicker: 'Step 10 · Sharing', h: 'Share each list, notebook and budget with the right people', ol: ['Tap the 👥 **Sharing** button at the top and type their email under **Share with someone**.', 'Under **What can they open?**, tick the lists, notebooks and budgets — the one you have open is ticked already.', 'Under **What can they do?**, choose **Can edit** or **View only**, then tap **Share**.', 'Tap a person under **People** to set **None**, **View** or **Edit** for each list and notebook, or to **Email** them.'],
      note: 'Not signed up yet? They get an invite that turns into access when they register with that email. The red **Remove** button, with a person icon, takes away all their access at once.' },
    ar: { kicker: 'الخطوة ١٠ · المشاركة', h: 'شارك كل قائمة وكل دفتر مع الأشخاص المناسبين', ol: ['اضغط زر 👥 **المشاركة** في الأعلى واكتب بريده تحت **المشاركة مع شخص**.', 'تحت **ماذا يمكنه أن يفتح؟** حدّد القوائم والدفاتر والميزانيات — المفتوح أمامك محدد مسبقًا.', 'تحت **ماذا يمكنه أن يفعل؟** اختر **يمكنه التعديل** أو **عرض فقط**، ثم اضغط **مشاركة**.', 'اضغط على الشخص تحت **الأشخاص** لتختار **لا شيء** أو **عرض** أو **تعديل** لكل قائمة ودفتر، أو لمراسلته.'],
      note: 'لم يسجّل بعد؟ تصله دعوة تتحول إلى صلاحية عندما يسجّل بذلك البريد. زر **إزالة** الأحمر، بأيقونة الشخص، يلغي كل صلاحياته دفعة واحدة.' } },

  { kind: 'step', shots: ['omar-home', 'omar-viewonly'],
    en: { kicker: 'Step 11 · Shared with you', h: 'Open what others share with you', ol: ['What others share with you shows on **My space** under **Shared with you**, with the owner’s name. Tap one to open it.', 'A row at the top shows **Me** and each person who shares with you — tap a name to see only theirs.', 'With **Edit**, add items or write notes — their phone updates right away.', 'With view-only access, a yellow banner explains you can look but not change.'],
      note: 'Your changes to a shared note are kept in its history, under your name.' },
    ar: { kicker: 'الخطوة ١١ · المشارَك معك', h: 'افتح ما يشاركه الآخرون معك', ol: ['ما يشاركه الآخرون معك يظهر في **«مساحتي»** تحت **مشتركة معك** مع اسم صاحبه. اضغط عليه لفتحه.', 'يظهر في الأعلى صف فيه **أنا** وكل شخص يشاركك — اضغط على الاسم لترى ما شاركه فقط.', 'مع **تعديل** أضف الأغراض أو اكتب الملاحظات — وجواله يتحدّث فورًا.', 'مع صلاحية العرض فقط، يوضح شريط أصفر أنك ترى ولا تعدّل.'],
      note: 'تعديلاتك على الملاحظة المشتركة تُحفظ في سجلها باسمك.' } },

  { kind: 'step', shots: ['bell', 'inbox'],
    en: { kicker: 'Step 12 · Notifications', h: 'See what others changed', ol: ['When someone else changes something you share, the bell 🔔 at the top shows a red number.', 'Tap it to see who shared with you, added or ticked off items, added an amount, or wrote, edited or deleted a note.', 'Tap an entry to open that list, notebook or note.', 'Tap **Mark all as read** or **Clear all** to tidy up.'],
      note: 'Only other people’s changes show here, never your own. Anything new that arrives while the app is open also shows in a short message.' },
    ar: { kicker: 'الخطوة ١٢ · الإشعارات', h: 'اعرف ما غيّره الآخرون', ol: ['عندما يغيّر غيرك شيئًا تشاركونه، يظهر رقم أحمر على الجرس 🔔 في الأعلى.', 'اضغط عليه لترى من شاركك، ومن أضاف أو شطب أغراضًا، ومن أضاف مبلغًا، ومن كتب أو عدّل أو حذف ملاحظة.', 'اضغط على أي إشعار لتفتح القائمة أو الدفتر أو الملاحظة.', 'اضغط **تعليم الكل كمقروء** أو **مسح الكل** للترتيب.'],
      note: 'تظهر هنا تغييرات الآخرين فقط، لا تغييراتك. وما يصل والتطبيق مفتوح يظهر أيضًا في رسالة قصيرة.' } },

  { kind: 'step', shots: ['search', 'editnotebook'],
    en: { kicker: 'Step 13 · Search & manage', h: 'Find, edit and delete', ol: ['Tap 🔍 next to the tabs, under the name, to search the items or notes in the open list or notebook.', 'Tap the name in the bar at the top (▾) to jump to any other list, notebook or budget.', 'Tap ✎ — or ⋯ on My space — to rename it, change its icon or description, or tap the red **Delete** button.', 'The edit sheet also shows when it was created, to the minute.'],
      note: 'Only the owner can create, edit or delete; every delete button is soft red with a bin icon. A short message confirms what was deleted, then fades away. Delete everything and the app offers **+ Create a list, notebook or budget**.' },
    ar: { kicker: 'الخطوة ١٣ · البحث والإدارة', h: 'ابحث وعدّل واحذف', ol: ['اضغط 🔍 بجانب التبويبات، تحت الاسم، للبحث في أغراض أو ملاحظات المفتوح أمامك.', 'اضغط الاسم في الشريط بالأعلى (▾) للانتقال إلى أي قائمة أو دفتر أو ميزانية أخرى.', 'اضغط ✎ — أو ⋯ في «مساحتي» — لتغيير الاسم أو الأيقونة أو الوصف، أو اضغط زر **حذف** الأحمر.', 'وتعرض نافذة التعديل أيضًا وقت الإنشاء بالدقيقة.'],
      note: 'صاحب القائمة فقط ينشئ ويعدّل ويحذف، وكل زر حذف أحمر فاتح بأيقونة سلة. تؤكد رسالة قصيرة ما حُذف ثم تختفي. وإذا حذفت كل شيء يعرض التطبيق **«+ أنشئ قائمة أو دفترًا أو ميزانية»**.' } },

  { kind: 'step', shots: { en: ['ar:items', 'en:theme'], ar: ['en:items', 'ar:theme'] },
    en: { kicker: 'Step 14 · Language & colour', h: 'Your language, your colour', ol: ['Tap **عربي** or **English** — on the welcome screen, or in your name menu.', 'The whole layout switches to right-to-left with an Arabic font, and Arabic digits work.', 'Tap your name › **App colour**: ten colours, from Ocean (the default) to Cocoa.', 'Each phone remembers its own language and colour.'],
      note: 'Two people can use different languages and colours on the same shared list.' },
    ar: { kicker: 'الخطوة ١٤ · اللغة واللون', h: 'لغتك ولونك', ol: ['اضغط **عربي** أو **English** — في شاشة الترحيب أو من قائمة اسمك.', 'الواجهة كلها تتحول من اليمين لليسار بخط عربي، والأرقام العربية تعمل.', 'اضغط اسمك › **لون التطبيق**: عشرة ألوان، من الأزرق (الافتراضي) إلى البني.', 'كل جوال يتذكر لغته ولونه.'],
      note: 'شخصان يمكنهما استخدام لغتين ولونين مختلفين على القائمة المشتركة نفسها.' } },

  { kind: 'faq',
    en: { kicker: 'Tips & questions', h: 'Quick answers', cards: [
      ['Have a question?', 'Tap **💬** at the top, or **Help** in your menu, and ask the help chat — in English or Arabic.'],
      ['Slow, or no signal?', 'It opens at once from your phone. A small **Loading…** pill means the server is waking up — up to 30 seconds. Changes sync when you’re back online.'],
      ['Changed a note by mistake?', 'Open it, tap History and restore the version you want.'],
      ['What do I agree to?', 'A short **Terms of use** and **Privacy note**: your lists stay yours, no ads, no selling data. Read them at **/terms**.'],
      ['Forgot your password?', 'Reset by email isn’t switched on yet — ask the person who runs Tickwise.'],
      ['Can’t add items?', 'You have view-only access; ask its owner for Edit.'] ] },
    ar: { kicker: 'نصائح وأسئلة', h: 'إجابات سريعة', cards: [
      ['عندك سؤال؟', 'اضغط **💬** في الأعلى، أو **المساعدة** من قائمتك، واسأل محادثة المساعدة — بالعربي أو بالإنجليزي.'],
      ['بطيء أو بلا شبكة؟', 'يفتح فورًا من جوالك. علامة **جارٍ التحميل…** الصغيرة تعني أن الخادم يستيقظ — حتى ٣٠ ثانية. والتغييرات تتزامن عند عودة الاتصال.'],
      ['عدّلت ملاحظة بالخطأ؟', 'افتحها، واضغط السجل، واسترجع النسخة التي تريدها.'],
      ['على ماذا أوافق؟', '**شروط استخدام** و**ملاحظة خصوصية** قصيرتان: قوائمك ملكك، بلا إعلانات ولا بيع للبيانات. اقرأهما على **‎/terms**.'],
      ['نسيت كلمة المرور؟', 'الاستعادة بالبريد غير مفعّلة بعد — اسأل المسؤول عن تيك وايز.'],
      ['لا تستطيع الإضافة؟', 'لديك صلاحية عرض فقط؛ اطلب من صاحب القائمة صلاحية التعديل.'] ] } },

  { kind: 'end',
    en: { kicker: 'Start today', h: 'Make your first shared list', url: 'sharedlists.azurewebsites.net', p: 'Open it on your phone, sign up, and add it to your home screen.' },
    ar: { kicker: 'ابدأ اليوم', h: 'أنشئ أول قائمة مشتركة', url: 'sharedlists.azurewebsites.net', p: 'افتحه على جوالك، وسجّل، وأضفه إلى الشاشة الرئيسية.' } },
];
