// The slides (about/slides), in English and Arabic. render-slides.js turns each one into a 1600x900 JPG.
// Kinds: title, cards, solution, features, built, quality, part, step (text + 1 or 2 phone shots), faq, end.
// Phone shots come from tools/slides/shots/<lang>/<name>.png (made by take-screenshots.js); "en:items" picks a language.
// **bold** is allowed in text.

export const TESTS = { total: 0, passed: 0, failed: 0 }; // filled in by render-slides.js from tools/slides/test-counts.json

export const SLIDES = [
  { kind: 'title', shots: ['welcome'],
    en: { kicker: 'December 2026', h: 'Tickwise', p: 'Lists, notebooks, budgets, split costs, a weight tracker, money collections, savings circles and contacts you share with the people you choose — what it is, why it matters, and how to use it.', pills: ['Business overview', 'User guide'] },
    ar: { kicker: 'ديسمبر ٢٠٢٦', h: 'تيك وايز', p: 'قوائم ودفاتر ملاحظات وميزانيات وتقسيم مصاريف ومتابعة للوزن وجمع مبالغ وجمعيات وجهات اتصال تشاركها مع من تختار — ما هي، ولماذا تهم، وكيف تستخدمها.', pills: ['نظرة عامة', 'دليل الاستخدام'] } },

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
      bullets: ['Opens in any phone browser — nothing to install from a store', 'One **+ New** button: a list to tick off, a notebook to write in, a budget, split costs, a weight tracker, a money collection, a savings circle or contacts', 'Every note keeps its history: who changed what, and every earlier version', 'You choose who can view or edit each list and notebook', 'A 🔔 bell — and your phone — tells you what others did and what’s due', 'Reminders, photos, templates and recipes', 'Arabic and English, thirty colours, light or dark'] },
    ar: { kicker: 'الحل', h: 'قوائم ودفاتر حيّة، تشاركها واحدة واحدة', p: 'أنشئ قائمة لأي شيء — تسوق أو مهام أو تجهيز سفر أو مناسبة — أو دفترًا لما تكتبه. شارك كل واحدة مع من يحتاجها، والجميع يرى كل تغيير على جواله فورًا.',
      bullets: ['يفتح في متصفح أي جوال — بدون تثبيت من متجر', 'زر **«+ جديد»** واحد: قائمة تعلّم عليها، أو دفتر تكتب فيه، أو ميزانية، أو تقسيم مصاريف، أو متابعة للوزن، أو جمع مبلغ، أو جمعية، أو جهات اتصال', 'كل ملاحظة تحتفظ بسجلها: من غيّر ماذا، وكل نسخة سابقة', 'تختار من يرى أو يعدّل كل قائمة وكل دفتر', 'جرس 🔔 — وجوالك — يخبرك بما فعله الآخرون وما حان موعده', 'تذكيرات وصور وقوالب ووصفات', 'عربي وإنجليزي، ثلاثون لونًا، فاتح أو داكن'] } },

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
    en: { kicker: 'Features at a glance', h: 'Twelve things the app does for you', cards: [
      ['bell', 'Live sync & alerts', 'Changes reach every phone in seconds; the bell shows what others did.'],
      ['list', 'Lists of every kind', 'Shopping, to-do, packing, events; “2 kg rice”, repeats, photos, attached files, templates, recipes.'],
      ['book', 'Shared notebooks', 'Notes you write together, with headings, checklists, colours, photos and every version kept.'],
      ['clock', 'Reminders', 'One Reminders page with a calendar that reminds you again and again, and reminders you can share.'],
      ['wallet', 'Budgets & split costs', '% of your limit, a pie chart by category, and who owes whom.'],
      ['star', 'Collections & savings circles', 'Who paid into a collection, and whose turn it is to take the pot.'],
      ['scale', 'Weight tracker', 'Lose or gain: weigh-ins, a goal, how much is left to go, and a chart.'],
      ['people', 'Contacts', 'People’s numbers and business cards; call or message in one tap.'],
      ['lock', 'Share each one', 'None, View or Edit for each person, on each one you make.'],
      ['search', 'My pocket & archive', 'Everything on one page, in six layouts; archive what you’re done with.'],
      ['globe', 'Arabic & English', 'Full right-to-left layout and Arabic input.'],
      ['cloud', 'Opens instantly', 'Opens at once from your phone, works with no signal, syncs later.'] ] },
    ar: { kicker: 'الميزات باختصار', h: 'اثنا عشر شيئًا يقوم بها التطبيق لك', cards: [
      ['bell', 'مزامنة فورية وتنبيهات', 'التغييرات تصل كل الجوالات خلال ثوانٍ، والجرس يعرض ما فعله الآخرون.'],
      ['list', 'قوائم لكل شيء', 'تسوق، مهام، سفر، مناسبات؛ «٢ كيلو رز»، أغراض تتكرر، صور وملفات، قوالب ووصفات.'],
      ['book', 'دفاتر ملاحظات مشتركة', 'ملاحظات تكتبونها معًا، بعناوين وقوائم مهام وألوان وصور، وكل نسخة محفوظة.'],
      ['clock', 'التذكيرات', 'صفحة تذكيرات واحدة بتقويم، تذكّرك مرة بعد مرة في الجرس وعلى جوالك.'],
      ['wallet', 'الميزانيات وتقسيم المصاريف', 'نسبة الصرف من حدّك، ورسم دائري للفئات، ومن يدين لمن.'],
      ['star', 'جمع المبالغ والجمعيات', 'من دفع في جمع المبلغ، ودور من في استلام الجمعية.'],
      ['scale', 'متابعة الوزن', 'إنقاص أو زيادة: أوزانك، وهدف، وكم بقي لك، ورسم بياني.'],
      ['people', 'جهات الاتصال', 'أرقام الأشخاص وبطاقات عملهم؛ واتصل أو راسل بضغطة.'],
      ['lock', 'شارك كل واحدة', 'لا شيء أو عرض أو تعديل لكل شخص، على كل ما تنشئه.'],
      ['search', 'جيبي والأرشيف', 'كل شيء في صفحة واحدة بستة أشكال، وأرشف ما انتهيت منه.'],
      ['globe', 'عربي وإنجليزي', 'واجهة كاملة من اليمين لليسار وكتابة بالعربي.'],
      ['cloud', 'يفتح فورًا', 'يفتح فورًا من جوالك، ويعمل بلا شبكة، ويتزامن لاحقًا.'] ] } },

  { kind: 'built',
    en: { kicker: 'How it works', h: 'Private, fast and low-cost by design', boxes: [
      ['people', 'Everyone’s phones', 'Any browser on iPhone or Android, added to the home screen.'],
      ['globe', 'One secure service', 'Delivers the app, checks every change and passes it to everyone’s phone in a second.'],
      ['db', 'One safe place', 'Accounts, lists, notes, budgets, photos, files and every note version, on Tickwise’s own equipment.'] ],
      notes: [
      ['lock', 'Private by design.', 'Every read and every change is checked: only the owner and the people it is shared with can open a list or notebook.'],
      ['cloud', 'Opens instantly, works offline.', 'The app and each list stay on the phone, so it opens at once; changes wait and sync when back online.'],
      ['star', 'Low running cost.', 'It runs on its own equipment, so everyday use costs next to nothing and there is nothing to buy.'] ] },
    ar: { kicker: 'كيف يعمل', h: 'خاص وسريع وقليل التكلفة من الأساس', boxes: [
      ['people', 'جوالات الجميع', 'أي متصفح على آيفون أو أندرويد، مضاف إلى الشاشة الرئيسية.'],
      ['globe', 'خدمة واحدة آمنة', 'تقدّم التطبيق وتتحقق من كل تغيير وتوصله إلى جوالات الجميع خلال ثانية.'],
      ['db', 'مكان واحد آمن', 'الحسابات والقوائم والملاحظات والميزانيات والصور والملفات وكل نسخة من الملاحظات، على أجهزة تيك وايز الخاصة.'] ],
      notes: [
      ['lock', 'الخصوصية من الأساس.', 'كل قراءة وكل تغيير يُتحقق منه: لا يفتح القائمة أو الدفتر إلا صاحبه ومن شاركه معهم.'],
      ['cloud', 'يفتح فورًا ويعمل بدون إنترنت.', 'التطبيق وكل قائمة يبقيان على الجوال، فيفتح فورًا، والتغييرات تنتظر وتتزامن عند عودة الاتصال.'],
      ['star', 'تكلفة تشغيل منخفضة.', 'يعمل على أجهزته الخاصة، فتكلفة الاستخدام اليومي شبه معدومة ولا شيء للشراء.'] ] } },

  { kind: 'quality',
    en: { kicker: 'Quality', h: 'Tested on every change', labels: ['automated checks', 'passed in the latest run', 'failed'],
      p: 'Before any change goes live, automated checks use the real app the way people do: signing up and agreeing to the terms, changing a password, adding and ticking items, the + New menu, notebooks, budgets with categories, split costs and who owes whom, a weight tracker with its goal and chart, money collections paid in cash or by bank, savings circles and their turns, contacts and their business cards, My pocket and its six layouts, archiving, units, due dates, reminders that come again, repeating items, templates, recipes, photos, attachments, working offline, sharing, a note edited from two phones, notifications, restoring versions, all thirty colours in light and dark, and Arabic. Installing on a real phone is checked by hand.' },
    ar: { kicker: 'الجودة', h: 'يُختبر مع كل تغيير', labels: ['فحص تلقائي', 'نجح في آخر تشغيل', 'فشل'],
      p: 'قبل أن يصل أي تغيير إلى المستخدمين، تستخدم فحوص تلقائية التطبيق الحقيقي كما يستخدمه الناس: التسجيل والموافقة على الشروط، تغيير كلمة المرور، إضافة الأغراض والتعليم عليها، قائمة «+ جديد»، الدفاتر، الميزانيات بفئاتها، تقسيم المصاريف ومن يدين لمن، متابعة الوزن بهدفها ورسمها، جمع المبالغ نقدًا أو عبر البنك، الجمعيات وأدوارها، جهات الاتصال وبطاقات عملها، «جيبي» وأشكالها الستة، الأرشفة، الوحدات، المواعيد، التذكيرات المتكررة، الأغراض المتكررة، القوالب، الوصفات، الصور، المرفقات، العمل بلا شبكة، المشاركة، ملاحظة تُعدّل من جوالين، الإشعارات، استرجاع النسخ، الألوان الثلاثون فاتحةً وداكنة، والعربية. أما التثبيت على جوال حقيقي فيُفحص يدويًا.' } },

  { kind: 'part',
    en: { kicker: 'Part 2', h: 'User guide', p: 'Twenty-eight steps, from signing up to due dates, reminders that come again, photos, formatted notebooks with full history, budgets, split costs and paying back, a weight tracker, collecting money, savings circles, contacts, your own view of My pocket, archiving and notifications.' },
    ar: { kicker: 'الجزء الثاني', h: 'دليل الاستخدام', p: 'ثمانٍ وعشرون خطوة، من التسجيل إلى المواعيد والتذكيرات المتكررة والصور ودفاتر الملاحظات المنسّقة بسجلها الكامل والميزانيات وتقسيم المصاريف والسداد ومتابعة الوزن وجمع المبالغ والجمعيات وجهات الاتصال وعرض «جيبي» على ذوقك والأرشفة والإشعارات.' } },

  { kind: 'step', shots: ['welcome', 'signup'],
    en: { kicker: 'Step 1 · Get started', h: 'Open the app and sign up', ol: ['Open **tickwise.incodiya.com** on your phone.', 'Tap Share › **Add to Home Screen** (or **Install app** in your menu) so it opens like an app.', 'The short welcome screen sums it up — tap **Get started** (or **I already have an account**).', 'Enter your name, email and a password (6+ characters) twice, tick **I agree** to the Terms of use and Privacy note, then tap **Register**.'],
      note: 'The links open the short terms in a new tab, so the form stays filled in. If something is missing, a red box above the button says what and marks the field. Already registered? Tap **Sign in**.' },
    ar: { kicker: 'الخطوة ١ · البداية', h: 'افتح التطبيق وسجّل', ol: ['افتح **tickwise.incodiya.com** على جوالك.', 'اضغط مشاركة › **إضافة إلى الشاشة الرئيسية** (أو **تثبيت التطبيق** من قائمتك) ليفتح كتطبيق.', 'شاشة الترحيب القصيرة تلخّص التطبيق — اضغط **ابدأ الآن — مجانًا**.', 'اكتب اسمك وبريدك وكلمة مرور (٦ أحرف أو أكثر) مرتين، وعلّم **أوافق** على شروط الاستخدام وملاحظة الخصوصية، ثم اضغط **تسجيل**.'],
      note: 'الرابطان يفتحان الشروط القصيرة في تبويب جديد، فيبقى النموذج كما هو. وإذا نقص شيء، يوضح مربع أحمر فوق الزر ما المطلوب ويحدد الحقل. مسجّل من قبل؟ اضغط **تسجيل الدخول**.' } },

  { kind: 'step', shots: ['empty', 'items'],
    en: { kicker: 'Step 2 · Add items', h: 'Add what you need', ol: ['A new account starts empty: tap **+ Create your first one**, then **List**, name it and tap **Create**.', 'Type in the bar at the bottom and tap **Add** — a number first or last is the quantity, with a unit if you like: “2 milk” or “1 kg chicken”.', 'Add a description after a dash: “2 milk - full fat”.', 'Tap an item to edit its name, description, amount, unit or section; use − and + for quantity.'],
      note: 'Items sort into sections by themselves, each in its own colour; the rail on the side jumps to a section. Each item shows the day it was added.' },
    ar: { kicker: 'الخطوة ٢ · إضافة الأغراض', h: 'أضف ما تحتاجه', ol: ['الحساب الجديد يبدأ فارغًا: اضغط **«+ أنشئ أول واحد»** ثم **قائمة**، وسمّها واضغط **إنشاء**.', 'اكتب في الشريط بالأسفل واضغط **إضافة** — الرقم في البداية أو النهاية هو الكمية، ومعه وحدة إن شئت: «حليب ٢» أو «١ كيلو دجاج».', 'أضف وصفًا بعد شرطة: «حليب ٢ - كامل الدسم».', 'اضغط على الغرض لتعديل اسمه أو وصفه أو كميته أو وحدته أو قسمه، واستخدم − و+ للكمية.'],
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

  { kind: 'step', shots: ['due-edit', 'due'],
    en: { kicker: 'Step 5 · Repeats', h: 'Items that come back, and who gets them', ol: ['Tap an item to open **Edit item**.', 'Under **Repeat**, choose every day, week, 2 weeks, month or **On chosen days…** (like Sun and Wed): once ticked it waits under **Coming back**, then returns by itself.', 'On a shared list, pick a person under **Who gets it**: they see **Me** on it and get a notification.', 'Tap **Save**.'],
      note: 'Times and reminders live on your **Reminders** page, not on list items.' },
    ar: { kicker: 'الخطوة ٥ · التكرار', h: 'أغراض ترجع وحدها، ومن يتولّاها', ol: ['اضغط على الغرض لفتح **تعديل الغرض**.', 'تحت **التكرار** اختر كل يوم أو أسبوع أو أسبوعين أو شهر أو **في أيام أختارها…** (مثل الأحد والأربعاء): بعد التأشير ينتظر تحت **سيعود** ثم يرجع وحده.', 'في القائمة المشتركة اختر شخصًا تحت **مَن يتولّاه**: يرى **أنا** عليه ويصله إشعار.', 'اضغط **حفظ**.'],
      note: 'الأوقات والتذكيرات في صفحة **التذكيرات**، لا على أغراض القوائم.' } },

  { kind: 'step', shots: ['remind', 'remind-edit'],
    en: { kicker: 'Step 6 · Reminders', h: 'Reminders that come again', ol: ['Tap **+ New**, then **Reminder**. Write what to remember, like “Take my medicine”, and pick the day and time. All reminders live on your one **Reminders** page.', 'Under **Remind me again**, choose how often — every 15 minutes, every hour, every day, every week — or **Other…** for any number of minutes, hours, days or weeks. Set **Until** to stop at a time, like **until 8 pm**.', 'Under **Share this reminder with**, pick people: their phone reminds them too. Dots in the week strip mark days with reminders; tap the month name for the whole month.'],
      note: 'Under **Repeat the whole reminder**, it all comes back every week or on days you pick.' },
    ar: { kicker: 'الخطوة ٦ · التذكيرات', h: 'تذكيرات تتكرر', ol: ['اضغط **+ جديد** ثم **تذكير**. اكتب ما تريد تذكّره، مثل «أخذ الدواء»، واختر اليوم والوقت — لا حاجة لإنشاء شيء أولًا: كل التذكيرات في صفحة **التذكيرات** الواحدة.', 'تحت **كرّر التذكير** اختر كل كم — كل ١٥ دقيقة أو ساعة أو يوم أو أسبوع — أو **مدة أخرى…** لأي مدة. وحدّد **حتى** ليتوقف عند وقت، مثل **حتى ٨ مساءً**.', 'من **شارك هذا التذكير مع** اختر أشخاصًا: يصلهم في صفحة التذكيرات لديهم ويذكّرهم جوالهم أيضًا. وتظهر نقطة تحت كل يوم فيه تذكير: اضغط اليوم لترى تذكيراته بالترتيب، أو اسم الشهر لترى الشهر كاملًا. والتذكيرات **الفائتة** تبقى في الأعلى.'],
      note: 'ومن **تكرار التذكير كله** يعود كله كل أسبوع أو في أيام تختارها.' } },

  { kind: 'step', shots: ['photo', 'files'],
    en: { kicker: 'Step 7 · Photos and files', h: 'Show exactly which one', ol: ['Tap an item, then **Add photo** under Photo — take a picture or pick one — and tap **Save**.', 'A small picture shows on the item; tap it to see it full size, or to **Remove** it.', 'In a note, tap **Add photo**: a note can have up to 6, shown on its card too.', 'On a list, tap **+ Add** beside **Attachments** for up to 3 files, such as a PDF of your tickets.'],
      note: 'Everyone the list or notebook is shared with sees them. Adding one needs a connection.' },
    ar: { kicker: 'الخطوة ٧ · الصور والملفات', h: 'أرِهم بالضبط أيّها', ol: ['اضغط على الغرض، ثم **إضافة صورة** تحت الصورة — التقط صورة أو اختر واحدة — واضغط **حفظ**.', 'تظهر صورة صغيرة على الغرض، اضغط عليها لتراها كاملة أو **لإزالتها**.', 'في الملاحظة اضغط **إضافة صورة**: للملاحظة حتى ٦ صور، تظهر على بطاقتها أيضًا.', 'في القائمة اضغط **+ إضافة** بجانب **المرفقات** لإرفاق حتى ٣ ملفات، مثل تذاكرك بصيغة PDF.'],
      note: 'يراها كل من تشاركه القائمة أو الدفتر. وإضافتها تحتاج اتصالًا.' } },

  { kind: 'step', shots: ['newmenu', 'newlist'],
    en: { kicker: 'Step 8 · + New', h: 'One button for every list', ol: ['Tap **+ New** in My pocket — or **+** at the top of an open list — then **List**.', 'Pick a type: **Shopping**, **To-do**, **Packing** or **Event**.', 'Type a name and an optional description, pick an icon, tap **Create**.', 'Each type brings its own sections and suggestions — chores, calls and bills for a to-do list, for example.'],
      note: 'Change a list’s type, name, icon or description any time with ✎. The same menu makes a **Notebook** (step 10), a **Budget** (step 13), **Split costs** (step 15), a **Weight tracker** (step 17), a **money collection** (step 18), a **savings circle** (step 19) or **Contacts** (step 20), and can start from a template (step 9).' },
    ar: { kicker: 'الخطوة ٨ · «+ جديد»', h: 'زر واحد لكل قائمة', ol: ['اضغط **«+ جديد»** في «جيبي» — أو **+** أعلى القائمة المفتوحة — ثم **قائمة**.', 'اختر النوع: **تسوق** أو **مهام** أو **تجهيز سفر** أو **مناسبة**.', 'اكتب اسمًا ووصفًا اختياريًا، واختر أيقونة، ثم اضغط **إنشاء**.', 'لكل نوع أقسامه واقتراحاته — أعمال المنزل والمكالمات والفواتير لقائمة المهام مثلًا.'],
      note: 'غيّر نوع القائمة أو اسمها أو أيقونتها أو وصفها في أي وقت من ✎. والقائمة نفسها تنشئ **دفتر ملاحظات** (الخطوة ١٠) أو **ميزانية** (الخطوة ١٣) أو **تقسيم مصاريف** (الخطوة ١٥) أو **متابعة الوزن** (الخطوة ١٧) أو **جمع مبلغ** (الخطوة ١٨) أو **جمعية** (الخطوة ١٩) أو **جهات اتصال** (الخطوة ٢٠)، ويمكن أن تبدأ من قالب (الخطوة ٩).' } },

  { kind: 'step', shots: ['recipe', 'template'],
    en: { kicker: 'Step 9 · Recipes & templates', h: 'Fill a list in seconds', ol: ['On a shopping list, tap **🍲 Add from a recipe** and paste a recipe — one ingredient per line.', 'The ingredients are found with their amounts; untick what you already have and tap **Add**.', 'Tap ✎ on a list and **Save as a template** to keep its items.', 'Next time, under **+ New** › **List**, pick it under **Start from**: name, type and items are filled in.'],
      note: 'Pasting several lines into the add box offers the same list to tick. To delete a template, pick it and tap the bin next to it.' },
    ar: { kicker: 'الخطوة ٩ · الوصفات والقوالب', h: 'املأ القائمة بثوانٍ', ol: ['في قائمة التسوق اضغط **🍲 أضف من وصفة** والصق الوصفة — مكوّن في كل سطر.', 'تُستخرج المكوّنات بكمياتها؛ ألغِ تحديد ما لديك واضغط **إضافة**.', 'اضغط ✎ على القائمة ثم **حفظ كقالب** لتحتفظ بأغراضها.', 'وفي المرة القادمة، من **«+ جديد»** › **قائمة** اختره تحت **ابدأ من**: يُملأ الاسم والنوع والأغراض.'],
      note: 'ولصق عدة أسطر في خانة الإضافة يعرض القائمة نفسها للاختيار. ولحذف قالب اختره واضغط سلة الحذف بجانبه.' } },

  { kind: 'step', shots: ['newnotebook', 'notebook'],
    en: { kicker: 'Step 10 · Notebooks', h: 'Write notes in a notebook', ol: ['Tap **+ New**, then **Notebook**; name it and tap **Create**.', 'Tap **+ New note**, type a title, then the text.', 'It saves itself as you type — **Saved** shows at the top.', 'Each note in a notebook needs its own title, and your lists and notebooks each need their own name.'],
      note: 'Each note card shows who changed it last — their initials, name and when. Anyone you give **Edit** can write in the notebook; **View** lets them read it.' },
    ar: { kicker: 'الخطوة ١٠ · دفاتر الملاحظات', h: 'اكتب ملاحظاتك في دفتر', ol: ['اضغط **«+ جديد»** ثم **دفتر ملاحظات**، وسمّه واضغط **إنشاء**.', 'اضغط **«+ ملاحظة جديدة»**، واكتب عنوانًا ثم النص.', 'تُحفظ وأنت تكتب — تظهر **تم الحفظ** في الأعلى.', 'لكل ملاحظة في الدفتر عنوان خاص بها، ولكل قائمة ودفتر لديك اسم خاص به.'],
      note: 'كل بطاقة ملاحظة تعرض آخر من عدّلها — الأحرف الأولى من اسمه واسمه ومتى. من تعطيه **تعديل** يكتب في الدفتر، و**عرض** يتيح له القراءة.' } },

  { kind: 'step', shots: ['note', 'note-colour'],
    en: { kicker: 'Step 11 · Formatting', h: 'Make a note easy to read', ol: ['Open a note: the formatting bar sits under the text — on a phone, right above the keyboard.', 'Tap **B**, **I** or **U** for bold, italic or underlined words, and the list buttons for **bullets**, **numbers** or a **checklist**. Tap a checklist box to tick it.', 'Tap **Aa** for a **Title**, a **Heading**, a bigger or smaller size, or strikethrough.', 'Tap the coloured **A** to give words a colour or a highlight.'],
      note: 'Everyone you share the notebook with sees the same look, and **History** keeps it too. **Clear formatting** under Aa takes it all off.' },
    ar: { kicker: 'الخطوة ١١ · التنسيق', h: 'اجعل الملاحظة سهلة القراءة', ol: ['افتح ملاحظة: شريط التنسيق تحت النص — وعلى الجوال فوق لوحة المفاتيح مباشرة.', 'اضغط **B** أو **I** أو **U** لكلمات عريضة أو مائلة أو مسطّرة، وأزرار القوائم لـ**قائمة نقطية** أو **مرقّمة** أو **قائمة مهام**. واضغط مربع المهمة لتعليمها.', 'اضغط **Aa** لـ**عنوان** أو **عنوان فرعي** أو حجم أكبر أو أصغر أو خط في المنتصف.', 'اضغط حرف **A** الملوّن لتلوين الكلمات أو تظليلها.'],
      note: 'يرى كل من تشاركه الدفتر الشكل نفسه، ويحفظه **السجل** أيضًا. و**إزالة التنسيق** تحت Aa تزيله كله.' } },

  { kind: 'step', shots: ['versions', 'changes'],
    en: { kicker: 'Step 12 · Note history', h: 'See every version, bring any back', ol: ['Open a note and tap **History**.', 'Each version shows who saved it and when.', 'Tap one: **Changes** marks what was added or removed; **Full text** shows it whole.', 'Tap **Restore this version** to bring it back — the restore is saved as a new version, so nothing is lost.'],
      note: 'The notebook’s **History** tab lists who created, changed, restored or deleted each note.' },
    ar: { kicker: 'الخطوة ١٢ · سجل الملاحظة', h: 'شاهد كل نسخة واسترجع أيًا منها', ol: ['افتح الملاحظة واضغط **السجل**.', 'كل نسخة تعرض من حفظها ومتى.', 'اضغط على نسخة: **التغييرات** تبيّن ما أُضيف أو حُذف، و**النص الكامل** يعرضها كاملة.', 'اضغط **استعادة هذه النسخة** لإعادتها — والاسترجاع نفسه يُحفظ كنسخة جديدة، فلا يضيع شيء.'],
      note: 'تبويب **السجل** في الدفتر يعرض من أنشأ أو غيّر أو استرجع أو حذف كل ملاحظة.' } },

  { kind: 'step', shots: ['newbudget', 'budget'],
    en: { kicker: 'Step 13 · Budgets', h: 'Add up what you spend', ol: ['Tap **+ New**, then **Budget**. Give it a name and, if you like, a **limit** and a **currency**.', 'Type what it was for and the amount — “Coffee 12.5” in one go works too — and tap **Add**.', 'The top shows what you spent, what’s left, **58% spent** and the days left in the month.', 'The bar is green on track, orange when you spend faster than the month goes by, and red over the limit. A note says the same, and how much a day keeps you within the limit.'],
      note: 'Tap an amount to change or delete it. Tap **Start a new month** when the month ends, or early when your salary comes, and pick which month it is: the amounts are kept in **History** and the budget starts again from 0.' },
    ar: { kicker: 'الخطوة ١٣ · الميزانيات', h: 'اجمع ما تصرفه', ol: ['اضغط **«+ جديد»** ثم **ميزانية**. سمِّها، ويمكنك وضع **حد** و**عملة**.', 'اكتب على ماذا صرفت والمبلغ — «قهوة ١٢٫٥» دفعة واحدة تعمل أيضًا — واضغط **إضافة**.', 'يظهر في الأعلى ما صرفته والمتبقي و**تم صرف ٥٨٪** والأيام الباقية في الشهر.', 'الشريط أخضر ضمن المعدل، وبرتقالي إذا صرفت أسرع من مرور الشهر، وأحمر فوق الحد. وتخبرك ملاحظة بذلك، وكم تصرف في اليوم لتبقى ضمن الحد.'],
      note: 'اضغط على أي مبلغ لتعديله أو حذفه. واضغط **ابدأ شهرًا جديدًا** عند نهاية الشهر، أو قبلها عند نزول راتبك، واختر الشهر: تُحفظ المبالغ في **السجل** وتبدأ الميزانية من صفر.' } },

  { kind: 'step', shots: ['budget-cats', 'budget-filter'],
    en: { kicker: 'Step 14 · Budget breakdown', h: 'See where the money went', ol: ['Each amount gets a category by itself — groceries, eating out, bills, travel, gifts, subscriptions, charity and more.', 'To pick one yourself, tap a chip under the add box while adding, or tap an amount later to change it.', 'A pie chart shows how much went on each category. Tap a slice, a category or a chip above the amounts, to see **only its amounts** and what they add up to.', 'Tap the **Counted** switch beside an amount to leave it out of the totals; it stays in the list. Everyone sharing the budget sees the same.'],
      note: 'Tap **Count them again** to bring left-out amounts back. Tap **⬇️ Export to Excel** to download every amount as a spreadsheet.' },
    ar: { kicker: 'الخطوة ١٤ · تفاصيل الميزانية', h: 'اعرف أين ذهب المال', ol: ['كل مبلغ يأخذ فئة وحده — بقالة، مطاعم، فواتير، سفر، هدايا، اشتراكات، صدقات وغيرها.', 'لتختارها بنفسك اضغط أحد الخيارات تحت مربع الإضافة أثناء الإضافة، أو اضغط على المبلغ لاحقًا لتغييرها.', 'رسم دائري يبيّن كم صُرف على كل فئة. اضغط على جزء من الرسم أو فئة أو أحد الخيارات فوق المبالغ، لترى **مبالغها فقط** ومجموعها.', 'اضغط مفتاح **محتسب** بجانب المبلغ ليُستبعد من المجموع ويبقى في القائمة. ويرى ذلك كل من يشارك الميزانية.'],
      note: 'اضغط **احتسابها من جديد** لإعادة المبالغ المستبعدة. واضغط **⬇️ تصدير إلى Excel** لتنزيل كل المبالغ في جدول.' } },

  { kind: 'step', shots: ['split-add', 'budget-paid'],
    en: { kicker: 'Step 15 · Split costs', h: 'Who paid, and who owes whom', ol: ['Tap **+ New**, then **Split costs**. Name it — “Trip to Abha”, “Flat rent” — and pick a currency if you like.', 'Share it with the people you split with and choose **Can edit**.', 'Tap **+ Add expense**: what it was for, how much, **who paid**, and who it’s **split between** (everyone, unless you untick someone).', 'The top says where you stand — **You get back 100** or **You owe 40** — and **Who owes what** has a **Settle** button for each person.'],
      note: 'Tap an expense to change or delete it. Everyone paid back? Tap **Start a new split**: the expenses are kept in **History** and it starts again from 0.' },
    ar: { kicker: 'الخطوة ١٥ · تقسيم المصاريف', h: 'من دفع، ومن عليه لمن', ol: ['اضغط **«+ جديد»** ثم **تقسيم المصاريف**. سمِّه — «رحلة أبها»، «إيجار الشقة» — واختر عملة إن أردت.', 'شاركه مع من تتقاسم معهم واختر **يمكنه التعديل**.', 'اضغط **+ إضافة مصروف**: على ماذا، وكم، و**من دفع**، و**على من يُقسَم** (الجميع، إلا إذا ألغيت تحديد أحدهم).', 'يخبرك الأعلى بموقفك — **يُرجَع لك 100** أو **عليك 40** — وفي **مَن عليه ماذا** زر **تسوية** لكل شخص.'],
      note: 'اضغط على أي مصروف لتعديله أو حذفه. سدّد الجميع؟ اضغط **ابدأ تقسيمًا جديدًا**: تُحفظ المصاريف في **السجل** ويبدأ من صفر.' } },

  { kind: 'step', shots: ['split-pay', 'split-paid'],
    en: { kicker: 'Step 16 · Paying back', h: 'Settle up when someone pays back', ol: ['Under **Who owes what**, tap **Settle** beside the person once they’ve paid you back — or once you’ve paid them.', '**Settle up with Omar** opens with the amount filled in and a line that says it plainly — “Omar Haddad pays you 275 SAR”. Add a note if you like and tap **Record payment**.', 'The payment shows under **Expenses** — “Omar Haddad paid you” — and the top says **You’re all square**.', 'Paid a different amount? Tap **💸 Record a payment** and pick who it’s from, who it’s to and how much.'],
      note: 'A payment evens out what people owe but isn’t counted as spending, so the total stays the same. Tap a payment to change or delete it.' },
    ar: { kicker: 'الخطوة ١٦ · السداد', h: 'سوِّ الحساب عندما يردّ أحدهم المبلغ', ol: ['تحت **مَن عليه ماذا** اضغط **تسوية** بجانب الشخص بعد أن يردّ لك المبلغ — أو بعد أن تدفع له.', 'تفتح **التسوية مع عمر** والمبلغ معبّأ، مع سطر يقولها بوضوح — «عمر حداد يدفع لك ٢٧٥ ر.س». أضف ملاحظة إن شئت واضغط **تسجيل الدفعة**.', 'تظهر الدفعة تحت **المصاريف** — «عمر حداد دفع لك» — ويقول الأعلى **حسابك مُسوّى**.', 'دُفع مبلغ مختلف؟ اضغط **💸 تسجيل دفعة** واختر من وإلى من وكم.'],
      note: 'الدفعة تسوّي ما على الأشخاص لكنها لا تُحسب مصروفًا، فيبقى المجموع كما هو. واضغط على الدفعة لتعديلها أو حذفها.' } },

  { kind: 'step', shots: ['newweight', 'weight'],
    en: { kicker: 'Step 17 · Weight tracker', h: 'Follow your weight to a goal', ol: ['Tap **+ New**, then **Weight tracker**. Name it, choose **Lose weight** or **Gain weight**, and pick **kg** or **lb**.', 'Write your **start weight** and, if you like, a **goal**, then tap **Create**.', 'Whenever you weigh yourself, type just the number — “87.1” — and tap **Add**.', 'The card shows your weight now, the change since last time, **Since start**, **Goal** and **To go**, with a chart of every weigh-in.'],
      note: 'Changes toward your goal show in green. Tap a weigh-in to change its weight or date, add a note, or delete it. A number far from your last one is checked first: tap **Add** again to keep it. It’s private unless you share it.' },
    ar: { kicker: 'الخطوة ١٧ · متابعة الوزن', h: 'تابع وزنك حتى تصل إلى هدفك', ol: ['اضغط **«+ جديد»** ثم **متابعة الوزن**. سمّها، واختر **إنقاص الوزن** أو **زيادة الوزن**، ثم **كغ** أو **رطل**.', 'اكتب **وزن البداية**، وإن شئت **الهدف**، ثم اضغط **إنشاء**.', 'كلما وزنت نفسك، اكتب الرقم فقط — «٨٧٫١» — واضغط **إضافة**.', 'تعرض البطاقة وزنك الآن والتغيّر منذ المرة السابقة و**منذ البداية** و**الهدف** و**المتبقي**، مع رسم لكل وزن سجّلته.'],
      note: 'التغيّر نحو هدفك يظهر بالأخضر. اضغط على أي وزن لتغيير الرقم أو التاريخ أو لإضافة ملاحظة أو لحذفه. والرقم البعيد عن وزنك السابق يُسأل عنه أولًا: اضغط **إضافة** مرة أخرى لحفظه. وهي خاصة بك ما لم تشاركها.' } },

  { kind: 'step', shots: ['newcollect', 'collect'],
    en: { kicker: 'Step 18 · Collect money', h: 'Collect an amount from a group', ol: ['Tap **+ New**, then **Collect money**. Name it — “Gift for Nora” — and, if you like, the **total to collect**, how much **each person pays** and a currency.', 'Tap **+ Add person**: pick someone you share it with or type any name, and write the amount.', 'Choose how they paid: **Cash**, **Bank transfer** from their bank to yours, or **Other** — or **Not paid yet** for someone who still has to.', 'The card shows how much is in, how much is still to come, and the total in cash and in each of your banks. Tap **Paid** when the money comes.'],
      note: 'Tap a person to change the amount, the way they paid or the bank, or to delete them. Share it with **Can edit** and others can add people too; you’re told when someone pays.' },
    ar: { kicker: 'الخطوة ١٨ · جمع مبلغ', h: 'اجمع مبلغًا من مجموعة', ol: ['اضغط **«+ جديد»** ثم **جمع مبلغ**. سمِّه — «هدية نورة» — وإن أردت اكتب **المبلغ المطلوب جمعه** وما **يدفعه كل شخص** والعملة.', 'اضغط **+ إضافة شخص**: اختر شخصًا تشاركه معه أو اكتب أي اسم، واكتب المبلغ.', 'اختر طريقة الدفع: **نقدًا** أو **تحويل بنكي** من بنكه إلى بنكك أو **طريقة أخرى** — أو **لم يدفع بعد** لمن لم يدفع.', 'تعرض البطاقة كم وصل، وكم بقي، والمجموع نقدًا وفي كل بنك من بنوكك. واضغط **دفع** حين يصل المبلغ.'],
      note: 'اضغط على أي شخص لتغيير المبلغ أو طريقة الدفع أو البنك، أو لحذفه. شاركه بصلاحية **يمكنه التعديل** ليضيف غيرك أشخاصًا، ويصلك إشعار حين يدفع أحد.' } },

  { kind: 'step', shots: ['circle-setup', 'circle'],
    en: { kicker: 'Step 19 · Savings circle', h: 'Save together and take turns', ol: ['Tap **+ New**, then **Savings circle (ROSCA)**. Name it, write what **each person pays**, choose how often and the day of the **first round**.', 'Tap **+ Add person** for everyone who takes part, yourself too. Tap a name to change their **turn**, or tap **🎲 Draw lots**.', 'Tap **Start the circle**. From then on the amount is fixed.', 'Each round shows who receives the pot. Tap **Paid** as people pay. Once everyone has, hand it over and tap **Omar received the pot**: the next round opens.'],
      note: 'People can **join or leave midway**: the app works out who pays what, so it comes out even. The money is paid between you.' },
    ar: { kicker: 'الخطوة ١٩ · جمعية', h: 'ادّخروا معًا وخذوا الأدوار', ol: ['اضغط **«+ جديد»** ثم **جمعية**. سمّها، واكتب ما **يدفعه كل شخص**، واختر كل كم و**موعد أول دور**.', 'اضغط **+ إضافة شخص** لكل المشتركين، وأنت منهم. اضغط على أي اسم لتغيير **دوره**، أو اضغط **🎲 قرعة**.', 'اضغط **ابدأ الجمعية**. بعدها يثبت المبلغ.', 'يعرض كل دور من يستلم المبلغ. اضغط **دفع** كلما دفع أحد. وبعد أن يدفع الجميع سلّم المال واضغط **تسليم المبلغ إلى عمر**، فيفتح الدور التالي.'],
      note: 'استخدم السهمين لترى الأدوار الأخرى. ويمكن لأحد أن **ينضم أو ينسحب** قبل النهاية، ويحسب التطبيق ما يدفعه كل واحد. تيك وايز يحفظ السجل، أما المال فتدفعونه بينكم.' } },

  { kind: 'step', shots: ['newcontact', 'contact'],
    en: { kicker: 'Step 20 · Contacts', h: 'Keep numbers and business cards', ol: ['Tap **+ New**, then **Contact**: the form opens straight away.', 'Write the person’s **name**. Job title, company, numbers, email, website, address and note are optional.', 'Under **Business card**, take or choose a photo of the front, then the back, and tap **Save**.', 'Tap a person for their page: **Call**, **WhatsApp**, **Email**, **Map** and **Save to phone contacts**.'],
      note: 'Listed A to Z; the search box finds a name, a company or a number. The app doesn’t read the card, so type the details yourself. Add **labels**, like Work or Family, and tap one above the people to see only them.' },
    ar: { kicker: 'الخطوة ٢٠ · جهات الاتصال', h: 'احفظ الأرقام وبطاقات العمل', ol: ['اضغط **«+ جديد»** ثم **جهة اتصال**: يفتح النموذج مباشرة.', 'اكتب **اسم** الشخص. المسمى الوظيفي والشركة والأرقام والبريد والموقع والعنوان والملاحظة اختيارية.', 'تحت **بطاقة العمل** التقط صورة للوجه ثم الظهر، أو اخترها، واضغط **حفظ**.', 'اضغط على الشخص لتفتح صفحته: **اتصال** و**واتساب** و**بريد** و**الخريطة** و**حفظ في جهات اتصال الجوال**.'],
      note: 'الأسماء مرتبة أبجديًا، ويجد مربع البحث الاسم أو الشركة أو الرقم. التطبيق لا يقرأ البطاقة، فاكتب البيانات بنفسك. أضف **تصنيفات** مثل العمل أو العائلة، واضغط أحدها أعلى الأشخاص لترى من يحملونه فقط.' } },

  { kind: 'step', shots: ['home', 'home-kind'],
    en: { kicker: 'Step 21 · My pocket', h: 'Everything you have, on one page', ol: ['The app opens on **My pocket**: everything you have, with its progress, who it’s shared with and the day it was made.', 'Tap a tile, like **Lists**, **Budgets** or **Contacts**, to see one kind. The round **+** beside its name makes one more of it.', 'Type in the search box to find a name or anything inside — an item or a note.'],
      note: 'Tap a row to open it, or **⋯** to edit it. From an open list, tap **‹** at the top to come back — it stays beside the name as you scroll. With more than 20, Previous and Next page through them.' },
    ar: { kicker: 'الخطوة ٢١ · جيبي', h: 'كل ما لديك في صفحة واحدة', ol: ['يفتح التطبيق على **«جيبي»**: كل ما لديك، مع تقدّمه ومن تشاركه معهم وتاريخ إنشائه.', 'اضغط مربعًا، مثل **القوائم** أو **الميزانيات** أو **جهات الاتصال**، لترى نوعًا واحدًا. و**+** المستديرة بجانب اسمه تضيف واحدًا جديدًا منه.', 'اكتب في مربع البحث لتجد اسمًا أو أي شيء بداخلها — غرضًا أو ملاحظة.'],
      note: 'اضغط على الصف لفتحه، أو **⋯** لتعديله. ومن القائمة المفتوحة اضغط **‹** في الأعلى للعودة — ويبقى بجانب الاسم وأنت تمرّر. وإذا زادت عن ٢٠ تتنقل بينها بالسابق والتالي.' } },

  { kind: 'step', shots: ['view-menu', 'home-cards'],
    en: { kicker: 'Step 22 · Your view', h: 'Make My pocket look the way you like', ol: ['Tap the **View** button beside the search box in My pocket.', 'Pick a layout: **Rows**, **Compact**, **Grid**, **Cards** with a done ring, **Shelves** — a sideways row for each kind — or **Recent**, the latest changes first.', 'Under **Sort by**, choose **Your order**, **Last changed**, **Name A–Z**, **Newest first** or **Most to do**.', 'Under **Show**, switch kind sections, created dates and descriptions on or off. Tap **Done**.'],
      note: 'Each phone or computer remembers its own view. **Back to the usual view** undoes it all.' },
    ar: { kicker: 'الخطوة ٢٢ · طريقة العرض', h: 'اجعل «جيبي» بالشكل الذي تحبه', ol: ['اضغط زر **العرض** بجانب مربع البحث في «جيبي».', 'اختر الشكل: **صفوف** أو **مضغوط** أو **شبكة** أو **بطاقات** بدائرة الإنجاز أو **رفوف** — صف جانبي لكل نوع — أو **آخر النشاط**، الأحدث تعديلًا أولًا.', 'تحت **الترتيب حسب** اختر **ترتيبك** أو **آخر تعديل** أو **الاسم أ–ي** أو **الأحدث إنشاءً** أو **الأكثر متبقياً**.', 'تحت **إظهار** شغّل أو أوقف أقسام الأنواع وتاريخ الإنشاء والوصف، ثم اضغط **تم**.'],
      note: 'كل جوال أو كمبيوتر يتذكر عرضه. و**العودة إلى العرض المعتاد** تلغي كل ذلك.' } },

  { kind: 'step', shots: ['archive', 'archived'],
    en: { kicker: 'Step 23 · Archive', h: 'Put away what you’re done with', ol: ['Tap ⋯ on a row in My pocket — or ✎ in an open list, notebook, budget or split costs — and tap **Archive**.', 'It leaves My pocket but keeps everything in it.', 'Tap the dimmed **Archived** tile to find it: it opens read-only for everyone.', 'Tap **Restore** to bring it back to My pocket and use it again.'],
      note: 'Only the owner can archive or restore. People it’s shared with find it under their own Archived tile.' },
    ar: { kicker: 'الخطوة ٢٣ · الأرشيف', h: 'ضع جانبًا ما انتهيت منه', ol: ['اضغط ⋯ على صف في «جيبي» — أو ✎ في القائمة أو الدفتر أو الميزانية أو تقسيم المصاريف المفتوح — ثم **أرشفة**.', 'تختفي من «جيبي» لكنها تحتفظ بكل ما فيها.', 'اضغط مربع **الأرشيف** الباهت لتجدها: تُفتح للقراءة فقط للجميع.', 'اضغط **استعادة** لإعادتها إلى «جيبي» واستخدامها مجددًا.'],
      note: 'المالك فقط يستطيع الأرشفة والاستعادة، ومن تشاركها معهم يجدونها تحت «الأرشيف» عندهم.' } },

  { kind: 'step', shots: ['share', 'share-things'],
    en: { kicker: 'Step 24 · Sharing', h: 'Share each one with the right people', ol: ['Tap 👥 **Sharing** at the bottom. **People** shows everyone you share with; **My things** shows each list, notebook and budget with who can open it.', 'Tap **+ Share with someone** and type their email.', 'Tick what to share — the one you have open is ticked already — choose **Can edit** or **View only**, and tap **Share**.', 'Tap a person to set **None**, **View** or **Edit** for each one, share more with them, or **Stop sharing**.'],
      note: 'Not signed up yet? They get an invite that turns into access when they register with that email. Under **My things**, tap one to see who can open it and add someone right there.' },
    ar: { kicker: 'الخطوة ٢٤ · المشاركة', h: 'شارك كل واحدة مع الأشخاص المناسبين', ol: ['اضغط 👥 **المشاركة** في الأسفل. يعرض **الأشخاص** كل من تشاركهم، وتعرض **أشيائي** كل قائمة ودفتر وميزانية ومن يمكنه فتحها.', 'اضغط **+ شارك مع شخص** واكتب بريده.', 'حدّد ما تريد مشاركته — المفتوح أمامك محدد مسبقًا — واختر **يمكنه التعديل** أو **عرض فقط**، ثم اضغط **شارك**.', 'اضغط على الشخص لتختار **لا شيء** أو **عرض** أو **تعديل** لكل واحدة، أو لتشاركه المزيد، أو **إيقاف المشاركة**.'],
      note: 'لم يسجّل بعد؟ تصله دعوة تتحول إلى صلاحية عندما يسجّل بذلك البريد. وتحت **أشيائي** اضغط على أي واحدة لترى من يمكنه فتحها وتضيف شخصًا من هناك.' } },

  { kind: 'step', shots: ['omar-home', 'omar-viewonly'],
    en: { kicker: 'Step 25 · Shared with you', h: 'Open what others share with you', ol: ['What others share with you shows in **My pocket** under **Shared with you**, with the owner’s name. Tap one to open it.', 'A row at the top shows **Me** and each person who shares with you — tap a name to see only theirs.', 'With **Edit**, add items or write notes — their phone updates right away.', 'With view-only access, a yellow banner explains you can look but not change.'],
      note: 'Your changes to a shared note are kept in its history, under your name.' },
    ar: { kicker: 'الخطوة ٢٥ · المشارَك معك', h: 'افتح ما يشاركه الآخرون معك', ol: ['ما يشاركه الآخرون معك يظهر في **«جيبي»** تحت **مشتركة معك** مع اسم صاحبه. اضغط عليه لفتحه.', 'يظهر في الأعلى صف فيه **أنا** وكل شخص يشاركك — اضغط على الاسم لترى ما شاركه فقط.', 'مع **تعديل** أضف الأغراض أو اكتب الملاحظات — وجواله يتحدّث فورًا.', 'مع صلاحية العرض فقط، يوضح شريط أصفر أنك ترى ولا تعدّل.'],
      note: 'تعديلاتك على الملاحظة المشتركة تُحفظ في سجلها باسمك.' } },

  { kind: 'step', shots: ['bell', 'inbox'],
    en: { kicker: 'Step 26 · Notifications', h: 'See what others changed', ol: ['When someone else changes something you share, the bell 🔔 at the top shows a red number.', 'Tap it to see who shared with you, added or ticked off items, added an amount, or wrote, edited or deleted a note.', 'Tap an entry to open that list, notebook or note.', 'Tap **Mark all as read** or **Clear all** to tidy up.'],
      note: 'Only other people’s changes show here, never your own. Tap your name › **Phone notifications** to get them on your phone too, even with the app closed (on iPhone, from the Home Screen app).' },
    ar: { kicker: 'الخطوة ٢٦ · الإشعارات', h: 'اعرف ما غيّره الآخرون', ol: ['عندما يغيّر غيرك شيئًا تشاركونه، يظهر رقم أحمر على الجرس 🔔 في الأعلى.', 'اضغط عليه لترى من شاركك، ومن أضاف أو شطب أغراضًا، ومن أضاف مبلغًا، ومن كتب أو عدّل أو حذف ملاحظة.', 'اضغط على أي إشعار لتفتح القائمة أو الدفتر أو الملاحظة.', 'اضغط **تعليم الكل كمقروء** أو **مسح الكل** للترتيب.'],
      note: 'تظهر هنا تغييرات الآخرين فقط، لا تغييراتك. اضغط اسمك › **إشعارات الهاتف** لتصلك على جوالك أيضًا حتى والتطبيق مغلق (على آيفون من تطبيق الشاشة الرئيسية).' } },

  { kind: 'step', shots: ['search', 'editnotebook'],
    en: { kicker: 'Step 27 · Search & manage', h: 'Find, edit and delete', ol: ['In an open list or notebook, type in the search box under its name to find items or notes, in its History too. Tap ✕ to clear it.', 'Tap the name in the bar at the top (▾) for **Everything in My pocket**, and jump to any other one.', 'Tap ✎ — or ⋯ in My pocket — to rename it, change its icon or description, archive it (step 23), or tap the red **Delete** button.', 'The edit sheet also shows when it was created, to the minute.'],
      note: 'Only the owner can create, edit or delete; every delete button is soft red with a bin icon. A short message confirms what was deleted, then fades away. Delete everything and the app offers **+ Create your first one**.' },
    ar: { kicker: 'الخطوة ٢٧ · البحث والإدارة', h: 'ابحث وعدّل واحذف', ol: ['في القائمة أو الدفتر المفتوح اكتب في مربع البحث تحت الاسم لتجد الأغراض أو الملاحظات، وفي سجله أيضًا. واضغط ✕ لمسحه.', 'اضغط الاسم في الشريط بالأعلى (▾) لترى **كل ما في جيبي** وتنتقل إلى أي واحدة أخرى.', 'اضغط ✎ — أو ⋯ في «جيبي» — لتغيير الاسم أو الأيقونة أو الوصف، أو للأرشفة (الخطوة ٢٣)، أو اضغط زر **حذف** الأحمر.', 'وتعرض نافذة التعديل أيضًا وقت الإنشاء بالدقيقة.'],
      note: 'صاحب القائمة فقط ينشئ ويعدّل ويحذف، وكل زر حذف أحمر فاتح بأيقونة سلة. تؤكد رسالة قصيرة ما حُذف ثم تختفي. وإذا حذفت كل شيء يعرض التطبيق **«+ أنشئ أول واحد»**.' } },

  { kind: 'step', shots: ['usermenu', 'theme'],
    en: { kicker: 'Step 28 · Language & colour', h: 'Your language, your colour', ol: ['Tap **عربي** or **English** — on the welcome screen, or tap your name at the top › **Language**.', 'The whole layout switches to right-to-left with an Arabic font, and Arabic digits work.', 'Tap your name › **App colour**: thirty colours, with a small picture of the app that changes as you tap. Under them, pick **Auto**, **Light** or **Dark**.', 'Each phone remembers its own language, colour and light or dark.'],
      note: 'Two people can use different languages and colours on the same shared list.' },
    ar: { kicker: 'الخطوة ٢٨ · اللغة واللون', h: 'لغتك ولونك', ol: ['اضغط **عربي** أو **English** — في شاشة الترحيب، أو اضغط اسمك في الأعلى › **اللغة**.', 'الواجهة كلها تتحول من اليمين لليسار بخط عربي، والأرقام العربية تعمل.', 'اضغط اسمك › **لون التطبيق**: ثلاثون لونًا، وصورة صغيرة للتطبيق تتغيّر مع كل ضغطة. وتحتها اختر **تلقائي** أو **فاتح** أو **داكن**.', 'كل جوال يتذكر لغته ولونه ووضعه الفاتح أو الداكن.'],
      note: 'شخصان يمكنهما استخدام لغتين ولونين مختلفين على القائمة المشتركة نفسها.' } },

  { kind: 'faq',
    en: { kicker: 'Tips & questions', h: 'Quick answers', cards: [
      ['Have a question?', 'Tap **💬** at the top, or **Help** in your menu, and ask the help chat — in English or Arabic.'],
      ['Slow, or no signal?', 'It opens at once from your phone. After a quiet spell a small **Loading…** pill may show for up to 30 seconds. Changes sync when you’re back online.'],
      ['Changed a note by mistake?', 'Open it, tap History and restore the version you want.'],
      ['What do I agree to?', 'A short **Terms of use** and **Privacy note**: your lists stay yours, no ads, no selling data. Read them at **/terms**.'],
      ['Forgot your password?', 'Tap **Forgot password?** when you sign in: a link comes by email. To change it, tap your name › **Change password**.'],
      ['Can’t add items?', 'You have view-only access; ask its owner for Edit.'] ] },
    ar: { kicker: 'نصائح وأسئلة', h: 'إجابات سريعة', cards: [
      ['عندك سؤال؟', 'اضغط **💬** في الأعلى، أو **المساعدة** من قائمتك، واسأل محادثة المساعدة — بالعربي أو بالإنجليزي.'],
      ['بطيء أو بلا شبكة؟', 'يفتح فورًا من جوالك. بعد فترة هدوء قد تظهر علامة **جارٍ التحميل…** الصغيرة حتى ٣٠ ثانية. والتغييرات تتزامن عند عودة الاتصال.'],
      ['عدّلت ملاحظة بالخطأ؟', 'افتحها، واضغط السجل، واسترجع النسخة التي تريدها.'],
      ['على ماذا أوافق؟', '**شروط استخدام** و**ملاحظة خصوصية** قصيرتان: قوائمك ملكك، بلا إعلانات ولا بيع للبيانات. اقرأهما على **‎/terms**.'],
      ['نسيت كلمة المرور؟', 'اضغط **نسيت كلمة المرور؟** عند تسجيل الدخول: يصلك رابط بالبريد. ولتغييرها اضغط اسمك › **تغيير كلمة المرور**.'],
      ['لا تستطيع الإضافة؟', 'لديك صلاحية عرض فقط؛ اطلب من صاحب القائمة صلاحية التعديل.'] ] } },

  { kind: 'end',
    en: { kicker: 'Start today', h: 'Make your first shared list', url: 'tickwise.incodiya.com', p: 'Open it on your phone, sign up, and add it to your home screen.' },
    ar: { kicker: 'ابدأ اليوم', h: 'أنشئ أول قائمة مشتركة', url: 'tickwise.incodiya.com', p: 'افتحه على جوالك، وسجّل، وأضفه إلى الشاشة الرئيسية.' } },
];
