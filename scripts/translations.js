// Tickwise app — English / Arabic text
// To change any wording, edit it here. {name}-style placeholders are filled in by the app.

export const LANGS = ['en', 'ar'];

const EN = {
  docTitle: 'Tickwise',
  langSwitch: 'عربي',
  loading: 'Loading…',
  tabList: 'List', tabTick: 'Shop', tabHistory: 'History',
  addPlaceholder: 'Add an item… e.g. 2 milk - 1 L', add: 'Add', auto: '✨ Auto',
  editTitle: 'Edit item', name: 'Name', note: 'Description (brand, size, details)', optional: 'optional', descPh: 'e.g. lactose free, 1 L', listDesc: 'Description (optional)', listDescPh: 'e.g. For Friday’s dinner — budget 300 SAR', section: 'Section',
  delete: 'Delete', cancel: 'Cancel', save: 'Save', close: 'Close',

  heroTitle: 'Welcome to Tickwise',
  heroText: 'Lists, notes and budgets you share with the people you choose. Everyone sees every change right away.',
  invited: "You've been invited to a shared list 💚",
  feat1: 'Shared with anyone', feat2: 'Sorted for you', feat3: 'Tick off as you go',
  getStarted: 'Get started — it’s free',
  siteLink: '▶ Watch the demo & learn more', aboutApp: 'ℹ️ About', adminPage: 'Admin',
  f1t: 'Shared live', f1d: 'Share a list with family or friends. When someone adds or ticks an item, everyone sees it on their phone at once.',
  f2t: 'Lists of every kind', f2d: 'Shopping, to-dos, packing, events and more. Type “2 milk” and the amount is understood for you.',
  f3t: 'Tick off together', f3d: 'Big buttons for the shop or the day. Ticked items move to History, so you can add them again in one tap.',
  f4t: 'Sorted for you', f4d: 'Items fall into sections like Dairy, Bakery or Pantry by themselves, and you can pick another section as you add one.',
  f5t: 'Notebooks', f5d: 'Write notes for plans, schedules or ideas. Every change is saved as a version, and you can bring an old one back.',
  f6t: 'Budgets', f6d: 'Add what you spend and see it add up against a monthly limit. Start a new month and the old one stays in History.',
  f7t: 'You choose who sees what', f7d: 'For each list, notebook or budget, give each person View or Edit, or nothing. Change it any time.',
  f8t: 'Arabic & English', f8d: 'Switch language any time. Arabic gets a full right-to-left layout and Arabic digits. Pick your colour too.',
  haveAccount: 'I already have an account',
  yourName: 'Your name', namePh: 'e.g. Sara', email: 'Email', emailPh: 'you@example.com',
  password: 'Password', passPh: 'At least 6 characters',
  createAccount: 'Create your account', takes30: 'It takes 30 seconds.',
  welcomeBack: 'Welcome back', signInHint: 'Sign in to open your lists.',
  register: 'Register', signIn: 'Sign in', alreadyReg: 'Already registered? ', newHere: 'New here? ',
  createAnAccount: 'Create an account', forgot: 'Forgot password?',
  typeEmailFirst: 'Type your email above first.', resetSent: 'Check your email for a reset link.',
  errInUse: 'This email is already registered — tap "Sign in" below.',
  errEmail: 'Please enter a valid email address.',
  errWeak: 'Password needs at least 6 characters.',
  errCred: 'Email or password is incorrect.',
  errBanned: 'This account has been suspended. If you think this is a mistake, write to the contact on the Terms page.',
  errMany: 'Too many attempts. Please wait a minute and try again.',
  errNet: 'No internet connection. Please try again.',
  errDisabled: 'Email sign-in is not available right now.',
  resetUnavailable: 'Password reset by email is not available yet. Please ask the person who runs Tickwise for help.',
  errGeneric: 'Something went wrong. Please try again.',
  agreeTerms: 'I agree to the {terms} and the {privacy}.', termsLink: 'Terms of use', privacyLink: 'Privacy note',
  termsNeeded: 'Please tick the box to agree to the Terms of use and the Privacy note.',
  enterName: 'Please enter your name.', nameShort: 'Your name must have at least 3 letters.',
  confirmPass: 'Confirm password', confirmPassPh: 'Type your password again', confirmPassNeeded: 'Please type your password again to confirm it.', passMismatch: 'The two passwords don’t match.', enterEmailPass: 'Please enter your email and password.',

  cat_produce: 'Fruit & Veg', cat_dairy: 'Dairy & Eggs', cat_meat: 'Meat & Fish', cat_bakery: 'Bakery',
  cat_pantry: 'Pantry', cat_frozen: 'Frozen', cat_drinks: 'Drinks', cat_snacks: 'Snacks',
  cat_household: 'Household', cat_personal: 'Personal care', cat_baby: 'Baby', cat_other: 'Other',

  errPerm: "This phone isn't allowed to change the list.",
  errSave: "Couldn't save that change. Check your connection and try again.",
  viewOnlyMsg: 'You have view-only access to this list.',
  me: 'Me', you: 'you', addedBy: 'Added by {name}', check: 'Check {name}', uncheck: 'Uncheck {name}',
  summary: '{todo} to get · {done} in cart', nothingYet: 'Nothing on the list yet',
  viewOnlyTitle: '👁 View only', viewOnlyText: ' You can see {list} and its History, but not change it.',
  addAgain: 'Add again',
  emptyRo: 'This list is empty right now.',
  emptyTick: 'The list is empty — switch to List to add items.',
  emptyPlan: 'Add your first item below. Anything you add shows up on both phones.',
  allDone: 'All done! Everything is in the cart.',
  inCart: 'In the cart ({n})', clearChecked: 'Clear checked items (they stay in History)',
  today: 'Today', yesterday: 'Yesterday',
  noTrips: 'No trips yet. Every item you tick while shopping is saved here automatically, grouped by day.',
  statTrips: 'trips', statMonth: 'this month', statTop: 'most bought',
  by: ' · by ', and: ' & ', addOne: '+ Add', addAll: 'Add all {n} items to the list',

  myList: 'My list', listOf: "{name}'s list", list: 'List', viewSuffix: ' · view',
  myLists: 'My Lists', listsOf: "{name}'s Lists",
  installApp: 'Install app', installIos: 'To install: tap the Share button, then “Add to Home Screen”.', installOther: 'To install: open your browser menu and choose “Install app” or “Add to Home screen”.',
  signOut: 'Sign out', hi: 'Hi, {name}',
  createdOn: 'Created {date} at {time}',
  userMenu: 'Your account', editName: 'Edit name', appearance: 'Appearance', languageTitle: 'Language', moreTitle: 'More', profile: 'Profile', saveProfile: 'Save', profileSaved: 'Saved ✓', resetPassword: 'Change password', pwResetSent: 'We sent a link to {email} to set a new password.',
  noListsSummary: 'Nothing here yet', noListsTitle: 'You don’t have any lists, notebooks or budgets yet.', noListsOther: '{name} has no lists yet.', noListsText: 'Start with a list to tick things off, a notebook to write notes, or a budget to add up what you spend.', createFirstList: '+ Create a list',
  mainList: 'Main list', newList: '+ New list', newListTitle: 'New list', editListTitle: 'Edit list',
  newListSub: 'Its own items, tick-off mode and History. Share it with anyone you choose.',
  listName: 'List name', listNamePh: 'e.g. Party, Pharmacy, Ramadan', listIcon: 'Icon', create: 'Create',
  deleteList: 'Delete list', deleteNotebook: 'Delete notebook', confirmDeleteNotebook: 'Delete “{name}” with all its notes and their history? This can’t be undone.', enterListName: 'Please enter a name for the list.',
  confirmDeleteList: 'Delete “{name}” with all its items and history? This can’t be undone.',
  listCreated: '“{name}” is ready — add your first item.', listDeleted: 'List deleted.', listGone: 'That list was deleted.', notebookDeleted: 'Notebook deleted.', notebookGone: 'That notebook was deleted.',
  listCreateFail: "Couldn't create the list. Please try again.", editListAria: 'Edit {name}',
  listNameOf: '{list} · {name}',
  sharingBtn: 'Sharing', peopleNav: 'Whose lists', listsNav: 'Lists', editMainHint: 'The main list can be renamed but not deleted.',
  cantReach: "Can't reach the list yet — showing what's on this phone. It will update when you're back online.",
  noAccess: 'You no longer have access to this list.',
  liveStopped: 'Live updates stopped. Reopen the app to reconnect.',

  shareTitle: 'Sharing', shareSub: 'Choose who can open your lists, notebooks and budgets.',
  searchItems: 'Search items', searchItemsPh: 'Search this list and its History…', searchLists: 'Search lists', allLists: 'All lists', alsoIn: 'Also found in:', noListMatches: 'No lists match', noMatches: 'No items match your search.', searchCount: '{n} found for “{q}”', searchCountHist: '{n} days with “{q}”',
  inviteTitle: 'Share with someone',
  shareLead: 'Enter their email, even if they don’t have an account yet.', pickWhat: 'What can they open?', pickRole: 'What can they do?', grpLists: 'Lists', grpNotebooks: 'Notebooks', shareBtn: 'Share', listSep: '”, “', pickNone: 'Nothing chosen: they’re added and you can share later.', fPickFirst: 'Choose at least one list or notebook to share with {name}.', canOpenOne: 'Can open 1 of yours', canOpenN: 'Can open {n} of yours', notMyPeople: '{name} shares lists with you. Add them to your people to share yours back.', personOpen: 'Show what {name} can open', searchPeople: 'Search people by name or email', searchWhat: 'Search your lists, notebooks and budgets', noPeopleMatch: 'No one matches your search.',
  inviteLeadList: 'Enter their email, even if they have no account yet. They get “{list}” now; choose more lists below.', inviteLeadNone: 'Enter their email, even if they have no account yet, then choose which of your lists they can open.',
  bOneList: 'Can open 1 of your lists', bLists: 'Can open {n} of your lists', bNoLists: 'Nothing shared yet',
  theirAccess: 'Your lists they can open', noListsToShare: 'You have no lists or notebooks yet.', accessFor: 'Access to {list}',
  accNone: 'None', accView: 'View', accEdit: 'Edit',
  fListView: '{name} can now view “{list}”.', fListEdit: '{name} can now view and edit “{list}”.', fListNone: '{name} can no longer open “{list}”.', fAdded: '{name} was added. Choose below what they can open.',
  emailThem: 'Email {name}', mailSubject: '{name} shared lists with you on Tickwise',
  mailBody: 'Hi {name},\n\nI shared these lists with you on Tickwise:\n{lists}\n\nOpen the app and sign in with {email} to see them:\n{link}\n\n{me}',
  inviteLead: 'Enter the email they registered with, then choose what they can do with your list.',
  access: 'Access', canEdit: 'Can edit', canEditDesc: 'Add, change and tick things off',
  viewOnly: 'View only', viewOnlyDesc: 'See everything, but not change it',
  memberEmail: 'Their email', adding: 'Adding',
  members: 'People', noMembers: 'No one added yet', noMembersHint: 'Share a list or notebook above and the person shows up here.',
  bNoAccess: 'No access to your list', bCanView: 'Can view your list', bCanEdit: 'Can edit your list',
  bShared: 'Shares lists with you', bNotShared: "Hasn't shared any lists",
  confirmRemove: "Remove {name}? They won't be able to open any of your lists or notebooks anymore.",
  remove: 'Remove', openTheirList: 'Open their lists', shareMyList: 'Add to my people',
  makeViewOnly: 'Make view only', allowEditing: 'Allow editing',
  shareNote: 'People only see the lists, notebooks and budgets you choose for them. Each one can be view only or editable.',
  fOwn: "That's your own email. Enter the other person's email instead.",
  fAlready: '{name} already has access to your list.',
  fInvited: "{email} has no account yet, so we saved an invite. When they register with this email they'll see “{list}”.",
  fInvitedNone: '{email} has no account yet, so we saved an invite. Choose below what they’ll see when they register.',
  fAlreadyInvited: '{email} is already invited. They get access as soon as they register.',
  bPending: 'Invited · no account yet', fInviteRemoved: 'The invite for {email} was cancelled.',
  confirmCancelInvite: "Cancel the invite for {email}? They won't see your lists or notebooks when they register.",
  mailBodyNew: 'Hi,\n\nI shared these lists with you on Tickwise:\n{lists}\n\nCreate a free account with {email} to see them:\n{link}\n\n{me}',
  fAddFail: "Couldn't add them. Check your connection and try again.",
  fSharedView: '{name} can now view your list.', fSharedEdit: '{name} can now see and edit your list.',
  fShareFail: "Couldn't share your list. Please try again.",
  fRoleView: '{name} can now only view your list.', fRoleEdit: '{name} can now edit your list.',
  fRoleFail: "Couldn't change their access. Please try again.",
  fRemoved: '{name} can no longer open your lists or notebooks.', fRemoveFail: "Couldn't remove them. Please try again.",
  they: 'They', someone: 'Someone',
  // notes lists
  newAny: '+ New', createFirst: '+ Create a list, notebook or budget', newWhat: 'What would you like to create?', newKindList: 'List', newKindListDesc: 'Items to tick off: shopping, to-dos, packing, events.', newKindNotebook: 'Notebook', newKindNotebookDesc: 'Notes you write and share, with full history.',
  newNotebook: '+ New notebook', createFirstNotebook: '+ Create a notebook', newNotebookTitle: 'New notebook', editNotebookTitle: 'Edit notebook',
  newNotebookSub: 'A place for notes you write and share. Every note keeps its full history.',
  notebookName: 'Notebook name', notebookNamePh: 'e.g. Trip ideas, Recipes, Work',
  dupListName: 'You already have a list or notebook called “{name}”. Choose another name.',
  dupNoteName: 'There’s already a note called “{name}” in this notebook. Choose another title.',
  // budgets (lists of type "budget"): amounts with a name, added up against an optional limit
  newKindBudget: 'Budget', newKindBudgetDesc: 'Amounts with a name, added up for you: monthly spending, pocket money.',
  newBudgetTitle: 'New budget', editBudgetTitle: 'Edit budget', newBudgetSub: 'Write down what you spend and see the total. Set a limit to see how much is left.',
  budgetName: 'Budget name', budgetNamePh: 'e.g. December spending, Pocket money',
  budgetLimit: 'Limit to spend (optional)', budgetLimitPh: 'e.g. 500', budgetCurrency: 'Currency (optional)', budgetCurrencyPh: 'e.g. SAR, $, €',
  badLimit: 'Enter the limit as a number above 0, or leave it empty.',
  budgetCreated: '“{name}” is ready — add your first amount.', budgetDeleted: 'Budget deleted.', budgetGone: 'That budget was deleted.',
  deleteBudget: 'Delete budget', confirmDeleteBudget: 'Delete “{name}” with all its amounts and past months? This can’t be undone.',
  tabEntries: 'Spending', bSpent: 'Spent', bLimit: 'Limit', bLeft: 'Left', bOver: 'Over by', bTotal: 'Total', bSetLimit: 'Set a limit',
  bSummary: '{n} · {total} spent', bSummaryLeft: '{left} left of {limit}', bSummaryOver: '{over} over the {limit} limit',
  addEntryPh: 'What for? e.g. Coffee', addAmountPh: 'Amount', amount: 'Amount', editEntryTitle: 'Edit amount',
  needAmount: 'Add the amount too, e.g. Coffee 12.5', badAmount: 'That amount isn’t a number. Try e.g. 12.5',
  emptyBudget: 'Nothing spent yet. Add what you spend with its amount, e.g. Coffee 12.5', emptyBudgetRo: 'Nothing spent yet.',
  newMonth: 'Start a new month', newMonthConfirm: 'Keep these {n} in History with their total ({total}) and start again from 0?', newMonthYes: 'Start again', newMonthDone: 'Kept in History. The budget starts again from 0.',
  noPeriods: 'Nothing in History yet. When you start a new month, the month before is kept here with its total.',
  periodTotal: '{total}', periodOf: 'of {limit}', periodCount: '{n}',
  grpBudgets: 'Budgets', nSharedBudget: '{name} shared the budget {list} with you', nUnsharedBudget: '{name} stopped sharing the budget {list} with you', nBudgetDeleted: '{name} deleted the budget {list}',
  dupNameSaved: 'That name is already taken, so the change wasn’t saved.',
  noteNeedsTitle: 'Add a title to save this note.', noteNotSaved: 'Not saved yet',
  notesListCreated: '“{name}” is ready. Add your first note.',
  tabNotes: 'Notes', newNote: '＋ New note', untitled: 'Untitled note',
  noNotes: 'No notes yet. Tap “New note” to write the first one.', noNotesRo: 'No notes here yet.',
  noteTitlePh: 'Title', noteBodyPh: 'Write your note…', noteBack: 'Notes',
  noteSaved: 'Saved', noteSaving: 'Saving…', noteOffline: 'Saved on this phone. It will sync when you’re back online.',
  noteHistory: 'History', noteEditedBy: 'Edited by {name} · {when}', noteCreatedBy: 'Created by {name} · {when}',
  noteConflict: 'Someone else changed this note while you were writing. Your text is saved, and theirs is kept in History.',
  noteGone: 'This note was deleted.', noteDeleted: 'Note deleted.', deleteNote: 'Delete note',
  confirmDeleteNote: 'Delete this note and its history? This can’t be undone.',
  versionsTitle: 'Version history', versionsSub: 'Every change is kept. Tap a version to see what changed, or to bring it back.',
  versionN: 'Version {n}', versionCurrent: 'Current', versionRestored: 'Restored from version {n}',
  restoreVersion: 'Restore this version', versionRestoredMsg: 'Version {n} restored.',
  showChanges: 'Changes', showText: 'Full text', noVersions: 'No saved versions yet.', firstVersion: 'First version', noChanges: 'No changes to the text.',
  actCreated: 'Created “{title}”', actEdited: 'Edited “{title}”', actRestored: 'Restored an earlier version of “{title}”', actDeleted: 'Deleted “{title}”',
  noActivity: 'Nothing yet. Changes to notes will show here.', whoWhen: '{name} · {when}', viewOnlyNote: 'You can read this note but not change it.',
  setupNotFinished: 'Setup not finished.', notSyncing: 'Not syncing',
  // in-app notifications (notifications.js): what other people did on lists and notebooks shared with you
  inboxTitle: 'Notifications', inboxMarkAll: 'Mark all as read', inboxClear: 'Clear all', inboxUnread: '{n} unread',
  inboxEmpty: 'Nothing new yet. When someone shares a list or notebook with you, or adds, ticks off or writes something in one you share, you’ll see it here.',
  nAdded: '{name} added {what} to {list}', nTicked: '{name} ticked off {what} in {list}',
  nNoteCreated: '{name} wrote a new note “{note}” in {list}', nNoteEdited: '{name} edited the note “{note}” in {list}',
  nNoteRestored: '{name} brought back an earlier version of “{note}” in {list}', nNoteDeleted: '{name} deleted the note “{note}” from {list}',
  nSharedList: '{name} shared the list {list} with you', nSharedNotebook: '{name} shared the notebook {list} with you',
  nRoleEdit: 'You can add and change things.', nRoleView: 'You can view it.',
  nUnsharedList: '{name} stopped sharing the list {list} with you', nUnsharedNotebook: '{name} stopped sharing the notebook {list} with you',
  nListDeleted: '{name} deleted the list {list}', nNotebookDeleted: '{name} deleted the notebook {list}',
  nRemoved: '{name} stopped sharing their lists and notebooks with you',
  nMore: '{names} and {n} more', nAnd: ' and ', nSep: ', ', nNow: 'just now',
  // help chat
  themeTitle: 'App colour', themeHint: 'Saved on this device.', themeIndigo: 'Indigo', themeOcean: 'Ocean', themeSunset: 'Sunset', themePlum: 'Plum', themeGreen: 'Green', themeSet: '{name} colour is on.',
  helpHow: 'How can we help?', helpPopular: 'Popular questions', helpBrowse: 'Browse by topic', helpBack: '‹ Topics', helpMore: 'Related questions', helpCount: '{n} questions', helpCount1: '1 question', helpCount2: '2 questions',
  helpArea_start: 'Getting started', helpArea_lists: 'Lists and ticking off', helpArea_notes: 'Notebooks', helpArea_budget: 'Budgets', helpArea_share: 'Sharing and access', helpArea_notif: 'Notifications', helpArea_app: 'App, account and settings',
  helpTitle: 'Help', helpHello: 'Ask a question in your own words, or pick a topic below.',
  helpQ1: 'How do I share a list?', helpQ2: 'How do I tick things off?', helpQ3: 'How do I get back an older note?', helpQ4: 'How do I install the app?',
  helpPh: 'Ask a question about the app…', helpSend: 'Send', helpThinking: 'Writing an answer…',
  // loading feedback (loading-feedback.js): the pill at the top, busy buttons and first-load states
  busySave: 'Saving…', busyLoad: 'Loading…', busyWork: 'Still working…', busySlow: 'The server is waking up. This can take up to 30 seconds.',
  signingIn: 'Signing in…', creatingAccount: 'Creating your account…', sendingReset: 'Sending the link…', savingBtn: 'Saving…', signingOut: 'Signing out…',
  sharingNow: 'Sharing…', removingNow: 'Removing…', helpSending: 'Sending…',
  loadingLists: 'Loading your lists…', loadingList: 'Loading the list…', loadingNotes: 'Loading the notes…', loadingVersions: 'Loading earlier versions…',
  helpScope: 'Answers questions about using Tickwise only.', helpTooMany: 'That’s a lot of questions at once. Please wait a minute and try again.',
};

const AR = {
  docTitle: 'تيكوايز',
  langSwitch: 'English',
  loading: 'جارٍ التحميل…',
  tabList: 'القائمة', tabTick: 'التسوق', tabHistory: 'السجل',
  addPlaceholder: 'أضف غرضًا… مثال: ٢ حليب - ١ لتر', add: 'إضافة', auto: '✨ تلقائي',
  editTitle: 'تعديل الغرض', name: 'الاسم', note: 'الوصف (الماركة، الحجم، التفاصيل)', optional: 'اختياري', descPh: 'مثال: خالي اللاكتوز، ١ لتر', listDesc: 'الوصف (اختياري)', listDescPh: 'مثال: لعشاء يوم الجمعة — الميزانية ٣٠٠ ريال', section: 'القسم',
  delete: 'حذف', cancel: 'إلغاء', save: 'حفظ', close: 'إغلاق',

  heroTitle: 'أهلًا بكم في تيكوايز',
  heroText: 'قوائم وملاحظات وميزانيات تشاركها مع من تختار، ويرى الجميع كل تغيير فورًا.',
  invited: 'تمت دعوتك إلى قائمة مشتركة 💚',
  feat1: 'مشتركة مع من تريد', feat2: 'مرتبة تلقائيًا', feat3: 'حدّد أولًا بأول',
  getStarted: 'ابدأ الآن — مجانًا',
  siteLink: '▶ شاهد العرض واعرف المزيد', aboutApp: 'ℹ️ عن التطبيق', adminPage: 'الإدارة',
  f1t: 'مشتركة لحظيًا', f1d: 'شارك القائمة مع العائلة أو الأصدقاء. عندما يضيف أحد غرضًا أو يؤشّر عليه، يراه الجميع على هواتفهم فورًا.',
  f2t: 'قوائم لكل شيء', f2d: 'تسوق ومهام وسفر ومناسبات وغيرها. اكتب «٢ حليب» ويُفهم العدد تلقائيًا.',
  f3t: 'أنجزوا معًا', f3d: 'أزرار كبيرة للتسوق أو لمهام اليوم. ما تؤشّر عليه ينتقل إلى السجل، وتعيد إضافته بلمسة واحدة.',
  f4t: 'مرتبة تلقائيًا', f4d: 'تترتب الأغراض وحدها في أقسام مثل الألبان والمخبوزات والمواد الغذائية، ويمكنك اختيار قسم آخر عند الإضافة.',
  f5t: 'دفاتر ملاحظات', f5d: 'اكتب ملاحظات لخططك وجداولك وأفكارك. كل تعديل يُحفظ كنسخة، ويمكنك استرجاع أي نسخة قديمة.',
  f6t: 'ميزانيات', f6d: 'سجّل ما تصرفه وشاهد المجموع مقابل حدّ شهري. ابدأ شهرًا جديدًا ويبقى القديم في السجل.',
  f7t: 'أنت تختار من يرى ماذا', f7d: 'لكل قائمة أو دفتر أو ميزانية، أعطِ كل شخص مشاهدة أو تعديل أو لا شيء، وغيّر ذلك متى شئت.',
  f8t: 'عربي وإنجليزي', f8d: 'بدّل اللغة متى شئت. العربية بواجهة كاملة من اليمين لليسار وأرقام عربية، واختر لونك أيضًا.',
  haveAccount: 'لدي حساب بالفعل',
  yourName: 'اسمك', namePh: 'مثال: سارة', email: 'البريد الإلكتروني', emailPh: 'you@example.com',
  password: 'كلمة المرور', passPh: '٦ أحرف على الأقل',
  createAccount: 'أنشئ حسابك', takes30: 'لن يستغرق ذلك أكثر من ٣٠ ثانية.',
  welcomeBack: 'مرحبًا بعودتك', signInHint: 'سجّل الدخول لفتح قوائمك.',
  register: 'تسجيل', signIn: 'تسجيل الدخول', alreadyReg: 'لديك حساب؟ ', newHere: 'جديد هنا؟ ',
  createAnAccount: 'أنشئ حسابًا', forgot: 'نسيت كلمة المرور؟',
  typeEmailFirst: 'اكتب بريدك الإلكتروني في الأعلى أولًا.', resetSent: 'تحقق من بريدك الإلكتروني، أرسلنا لك رابطًا لإعادة تعيين كلمة المرور.',
  errInUse: 'هذا البريد مسجّل مسبقًا — اضغط «تسجيل الدخول» بالأسفل.',
  errEmail: 'يرجى إدخال بريد إلكتروني صحيح.',
  errWeak: 'يجب أن تتكون كلمة المرور من ٦ أحرف على الأقل.',
  errCred: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  errBanned: 'تم إيقاف هذا الحساب. إذا كنت تظن أن هذا خطأ، راسل جهة الاتصال في صفحة الشروط.',
  errMany: 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.',
  errNet: 'لا يوجد اتصال بالإنترنت. حاول مرة أخرى.',
  errDisabled: 'تسجيل الدخول بالبريد الإلكتروني غير متاح حاليًا.',
  resetUnavailable: 'إعادة تعيين كلمة المرور عبر البريد الإلكتروني غير متاحة بعد. اطلب المساعدة من المسؤول عن تطبيق تيكوايز.',
  errGeneric: 'حدث خطأ ما. حاول مرة أخرى.',
  agreeTerms: 'أوافق على {terms} و{privacy}.', termsLink: 'شروط الاستخدام', privacyLink: 'ملاحظة الخصوصية',
  termsNeeded: 'يرجى وضع علامة في المربع للموافقة على شروط الاستخدام وملاحظة الخصوصية.',
  enterName: 'يرجى إدخال اسمك.', nameShort: 'يجب أن يتكون الاسم من ٣ أحرف على الأقل.',
  confirmPass: 'تأكيد كلمة المرور', confirmPassPh: 'اكتب كلمة المرور مرة أخرى', confirmPassNeeded: 'يرجى كتابة كلمة المرور مرة أخرى لتأكيدها.', passMismatch: 'كلمتا المرور غير متطابقتين.', enterEmailPass: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',

  cat_produce: 'خضار وفواكه', cat_dairy: 'ألبان وبيض', cat_meat: 'لحوم وأسماك', cat_bakery: 'مخبوزات',
  cat_pantry: 'مواد غذائية', cat_frozen: 'مجمدات', cat_drinks: 'مشروبات', cat_snacks: 'وجبات خفيفة',
  cat_household: 'أدوات منزلية', cat_personal: 'عناية شخصية', cat_baby: 'أطفال', cat_other: 'أخرى',

  errPerm: 'لا يُسمح لهذا الهاتف بتعديل القائمة.',
  errSave: 'تعذّر حفظ التغيير. تحقق من الاتصال وحاول مرة أخرى.',
  viewOnlyMsg: 'لديك صلاحية العرض فقط لهذه القائمة.',
  me: 'أنا', you: 'أنت', addedBy: 'أضافه {name}', check: 'تحديد {name}', uncheck: 'إلغاء تحديد {name}',
  summary: 'المتبقي {todo} · في السلة {done}', nothingYet: 'القائمة فارغة حاليًا',
  viewOnlyTitle: '👁 عرض فقط', viewOnlyText: ' يمكنك رؤية {list} وسجلها، لكن لا يمكنك تعديلها.',
  addAgain: 'أضف مرة أخرى',
  emptyRo: 'هذه القائمة فارغة حاليًا.',
  emptyTick: 'القائمة فارغة — انتقل إلى «القائمة» لإضافة أغراض.',
  emptyPlan: 'أضف أول عنصر بالأسفل. كل ما تضيفه يظهر على جوالات من تشاركهم.',
  allDone: 'تم! كل شيء في السلة.',
  inCart: 'في السلة ({n})', clearChecked: 'مسح الأغراض المحددة (تبقى في السجل)',
  today: 'اليوم', yesterday: 'أمس',
  noTrips: 'لا توجد رحلات تسوق بعد. كل غرض تحدده أثناء التسوق يُحفظ هنا تلقائيًا، مرتبًا حسب اليوم.',
  statTrips: 'رحلات تسوق', statMonth: 'هذا الشهر', statTop: 'الأكثر شراءً',
  by: ' · بواسطة ', and: ' و', addOne: '+ إضافة', addAll: 'أضف كل الأغراض ({n}) إلى القائمة',

  myList: 'قائمتي', listOf: 'قائمة {name}', list: 'قائمة', viewSuffix: ' · عرض',
  myLists: 'قوائمي', listsOf: 'قوائم {name}',
  installApp: 'تثبيت التطبيق', installIos: 'للتثبيت: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».', installOther: 'للتثبيت: افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
  signOut: 'تسجيل الخروج', hi: 'مرحبًا، {name}',
  createdOn: 'أُنشئت في {date} الساعة {time}',
  userMenu: 'حسابك', editName: 'تعديل الاسم', appearance: 'المظهر', languageTitle: 'اللغة', moreTitle: 'المزيد', profile: 'الملف الشخصي', saveProfile: 'حفظ', profileSaved: 'تم الحفظ ✓', resetPassword: 'تغيير كلمة المرور', pwResetSent: 'أرسلنا رابطًا إلى {email} لتعيين كلمة مرور جديدة.',
  noListsSummary: 'لا شيء هنا بعد', noListsTitle: 'ليس لديك أي قوائم أو دفاتر أو ميزانيات بعد.', noListsOther: 'لا توجد قوائم لدى {name} بعد.', noListsText: 'ابدأ بقائمة لتحديد ما أنجزته، أو بدفتر لكتابة الملاحظات، أو بميزانية لجمع ما تصرفه.', createFirstList: '+ أنشئ قائمة',
  mainList: 'القائمة الرئيسية', newList: '+ قائمة جديدة', newListTitle: 'قائمة جديدة', editListTitle: 'تعديل القائمة',
  newListSub: 'لها عناصرها ووضع الإنجاز والسجل الخاص بها. شاركها مع من تختار.',
  listName: 'اسم القائمة', listNamePh: 'مثال: حفلة، صيدلية، رمضان', listIcon: 'الأيقونة', create: 'إنشاء',
  deleteList: 'حذف القائمة', deleteNotebook: 'حذف الدفتر', confirmDeleteNotebook: 'حذف «{name}» مع كل ملاحظاته وسجلها؟ لا يمكن التراجع عن ذلك.', enterListName: 'يرجى كتابة اسم للقائمة.',
  confirmDeleteList: 'حذف «{name}» مع كل أغراضها وسجلها؟ لا يمكن التراجع عن ذلك.',
  listCreated: '«{name}» جاهزة — أضف أول غرض.', listDeleted: 'تم حذف القائمة.', listGone: 'تم حذف هذه القائمة.', notebookDeleted: 'تم حذف الدفتر.', notebookGone: 'تم حذف هذا الدفتر.',
  listCreateFail: 'تعذر إنشاء القائمة. يرجى المحاولة مرة أخرى.', editListAria: 'تعديل {name}',
  listNameOf: '{list} · {name}',
  sharingBtn: 'المشاركة', peopleNav: 'قوائم مَن', listsNav: 'القوائم', editMainHint: 'يمكن إعادة تسمية القائمة الرئيسية لكن لا يمكن حذفها.',
  cantReach: 'لا يمكن الوصول إلى القائمة بعد — نعرض ما هو محفوظ على هذا الهاتف، وستتحدث عند عودة الاتصال.',
  noAccess: 'لم تعد لديك صلاحية الوصول إلى هذه القائمة.',
  liveStopped: 'توقفت التحديثات المباشرة. أعد فتح التطبيق لإعادة الاتصال.',

  shareTitle: 'المشاركة', shareSub: 'اختر من يمكنه فتح قوائمك ودفاترك وميزانياتك.',
  searchItems: 'البحث في العناصر', searchItemsPh: 'ابحث في هذه القائمة وسجلها…', searchLists: 'البحث في القوائم', allLists: 'كل القوائم', alsoIn: 'موجود أيضًا في:', noListMatches: 'لا توجد قوائم مطابقة', noMatches: 'لا توجد عناصر مطابقة لبحثك.', searchCount: 'وُجد {n} لـ«{q}»', searchCountHist: '{n} يوم فيه «{q}»',
  inviteTitle: 'المشاركة مع شخص',
  shareLead: 'أدخل بريده الإلكتروني حتى لو لم يكن لديه حساب بعد.', pickWhat: 'ماذا يمكنه أن يفتح؟', pickRole: 'ماذا يمكنه أن يفعل؟', grpLists: 'القوائم', grpNotebooks: 'الدفاتر', shareBtn: 'مشاركة', listSep: '»، «', pickNone: 'لم تختر شيئًا: ستتم إضافته ويمكنك المشاركة لاحقًا.', fPickFirst: 'اختر قائمة أو دفترًا واحدًا على الأقل لمشاركته مع {name}.', canOpenOne: 'يمكنه فتح شيء واحد مما لديك', canOpenN: 'يمكنه فتح {n} مما لديك', notMyPeople: '{name} يشارك قوائم معك. أضفه إلى أشخاصك لتشارك قوائمك معه أيضًا.', personOpen: 'عرض ما يمكن لـ{name} فتحه', searchPeople: 'ابحث عن شخص بالاسم أو البريد', searchWhat: 'ابحث في قوائمك ودفاترك وميزانياتك', noPeopleMatch: 'لا يوجد أحد يطابق بحثك.',
  inviteLeadList: 'أدخل بريده الإلكتروني حتى لو لم يكن لديه حساب بعد. سيحصل على «{list}» الآن، واختر قوائم أخرى في الأسفل.', inviteLeadNone: 'أدخل بريده الإلكتروني حتى لو لم يكن لديه حساب بعد، ثم اختر أي قوائمك يمكنه فتحها.',
  bOneList: 'يمكنه فتح قائمة واحدة من قوائمك', bLists: 'يمكنه فتح {n} من قوائمك', bNoLists: 'لم تشارك معه شيئًا بعد',
  theirAccess: 'قوائمك التي يمكنه فتحها', noListsToShare: 'ليس لديك قوائم أو دفاتر بعد.', accessFor: 'الصلاحية على {list}',
  accNone: 'لا شيء', accView: 'عرض', accEdit: 'تعديل',
  fListView: 'يمكن لـ{name} الآن رؤية «{list}».', fListEdit: 'يمكن لـ{name} الآن رؤية «{list}» وتعديلها.', fListNone: 'لم يعد بإمكان {name} فتح «{list}».', fAdded: 'تمت إضافة {name}. اختر في الأسفل ما يمكنه فتحه.',
  emailThem: 'راسل {name}', mailSubject: 'شارك {name} قوائم معك في تطبيق تيكوايز',
  mailBody: 'مرحبًا {name}،\n\nشاركت معك هذه القوائم في تطبيق تيكوايز:\n{lists}\n\nافتح التطبيق وسجّل الدخول بـ{email} لتراها:\n{link}\n\n{me}',
  inviteLead: 'أدخل البريد الإلكتروني الذي سجّل به، ثم اختر ما يمكنه فعله في قائمتك.',
  access: 'الصلاحية', canEdit: 'يمكنه التعديل', canEditDesc: 'الإضافة والتغيير والتحديد',
  viewOnly: 'عرض فقط', viewOnlyDesc: 'يرى كل شيء دون أن يغيّره',
  memberEmail: 'بريده الإلكتروني', adding: 'جارٍ الإضافة',
  members: 'الأشخاص', noMembers: 'لم تُضف أحدًا بعد', noMembersHint: 'شارك قائمة أو دفترًا في الأعلى وسيظهر الشخص هنا.',
  bNoAccess: 'لا صلاحية له على قائمتك', bCanView: 'يمكنه رؤية قائمتك', bCanEdit: 'يمكنه تعديل قائمتك',
  bShared: 'يشارك قوائم معك', bNotShared: 'لم يشارك أي قائمة',
  confirmRemove: 'إزالة {name}؟ لن يتمكن من فتح أي من قوائمك أو دفاترك بعد الآن.',
  remove: 'إزالة', openTheirList: 'فتح قوائمه', shareMyList: 'إضافة إلى أشخاصي',
  makeViewOnly: 'تحويل إلى عرض فقط', allowEditing: 'السماح بالتعديل',
  shareNote: 'لا يرى أي شخص إلا القوائم والدفاتر والميزانيات التي تختارها له. ويمكن جعل كل منها للعرض فقط أو قابلًا للتعديل.',
  fOwn: 'هذا بريدك أنت. أدخل بريد الشخص الآخر.',
  fAlready: '{name} لديه صلاحية على قائمتك بالفعل.',
  fInvited: 'لا يوجد حساب بالبريد {email} بعد، لذلك حفظنا دعوة. عندما يسجّل بهذا البريد سيرى «{list}».',
  fInvitedNone: 'لا يوجد حساب بالبريد {email} بعد، لذلك حفظنا دعوة. اختر في الأسفل ما سيراه عندما يسجّل.',
  fAlreadyInvited: '{email} مدعوّ بالفعل. سيحصل على الصلاحية فور تسجيله.',
  bPending: 'مدعوّ · لم يسجّل بعد', fInviteRemoved: 'أُلغيت دعوة {email}.',
  confirmCancelInvite: 'إلغاء دعوة {email}؟ لن يرى قوائمك أو دفاترك عندما يسجّل.',
  mailBodyNew: 'مرحبًا،\n\nشاركت معك هذه القوائم في تطبيق تيكوايز:\n{lists}\n\nأنشئ حسابًا مجانيًا بـ{email} لتراها:\n{link}\n\n{me}',
  fAddFail: 'تعذّرت الإضافة. تحقق من الاتصال وحاول مرة أخرى.',
  fSharedView: 'يمكن لـ{name} الآن رؤية قائمتك.', fSharedEdit: 'يمكن لـ{name} الآن رؤية قائمتك وتعديلها.',
  fShareFail: 'تعذّرت مشاركة قائمتك. حاول مرة أخرى.',
  fRoleView: 'أصبح بإمكان {name} رؤية قائمتك فقط.', fRoleEdit: 'أصبح بإمكان {name} تعديل قائمتك.',
  fRoleFail: 'تعذّر تغيير الصلاحية. حاول مرة أخرى.',
  fRemoved: 'لم يعد بإمكان {name} فتح قوائمك أو دفاترك.', fRemoveFail: 'تعذّرت الإزالة. حاول مرة أخرى.',
  they: 'الشخص', someone: 'شخص',
  // notes lists
  newAny: '+ جديد', createFirst: '+ أنشئ قائمة أو دفترًا أو ميزانية', newWhat: 'ماذا تريد أن تنشئ؟', newKindList: 'قائمة', newKindListDesc: 'عناصر تحددها عند إنجازها: تسوق، مهام، تجهيز سفر، مناسبات.', newKindNotebook: 'دفتر ملاحظات', newKindNotebookDesc: 'ملاحظات تكتبها وتشاركها، مع سجلها الكامل.',
  newNotebook: '+ دفتر ملاحظات جديد', createFirstNotebook: '+ أنشئ دفتر ملاحظات', newNotebookTitle: 'دفتر ملاحظات جديد', editNotebookTitle: 'تعديل دفتر الملاحظات',
  newNotebookSub: 'مكان للملاحظات التي تكتبها وتشاركها. كل ملاحظة تحتفظ بسجلها الكامل.',
  notebookName: 'اسم الدفتر', notebookNamePh: 'مثال: أفكار السفر، وصفات، العمل',
  dupListName: 'لديك بالفعل قائمة أو دفتر باسم «{name}». اختر اسمًا آخر.',
  dupNoteName: 'توجد ملاحظة باسم «{name}» في هذا الدفتر. اختر عنوانًا آخر.',
  newKindBudget: 'ميزانية', newKindBudgetDesc: 'مبالغ بأسمائها تُجمع لك: مصاريف الشهر، المصروف.',
  newBudgetTitle: 'ميزانية جديدة', editBudgetTitle: 'تعديل الميزانية', newBudgetSub: 'سجّل ما تصرفه واعرف المجموع. ضع حدًا لتعرف كم تبقّى.',
  budgetName: 'اسم الميزانية', budgetNamePh: 'مثال: مصاريف ديسمبر، المصروف',
  budgetLimit: 'الحد المسموح (اختياري)', budgetLimitPh: 'مثال: ٥٠٠', budgetCurrency: 'العملة (اختياري)', budgetCurrencyPh: 'مثال: ر.س، $',
  badLimit: 'اكتب الحد رقمًا أكبر من صفر، أو اتركه فارغًا.',
  budgetCreated: '«{name}» جاهزة — أضف أول مبلغ.', budgetDeleted: 'تم حذف الميزانية.', budgetGone: 'تم حذف هذه الميزانية.',
  deleteBudget: 'حذف الميزانية', confirmDeleteBudget: 'حذف «{name}» مع كل مبالغها والأشهر السابقة؟ لا يمكن التراجع عن ذلك.',
  tabEntries: 'المصاريف', bSpent: 'المصروف', bLimit: 'الحد', bLeft: 'المتبقي', bOver: 'تجاوزت بـ', bTotal: 'المجموع', bSetLimit: 'ضع حدًا',
  bSummary: '{n} · المجموع {total}', bSummaryLeft: 'المتبقي {left} من {limit}', bSummaryOver: 'تجاوزت حد {limit} بـ{over}',
  addEntryPh: 'على ماذا؟ مثال: قهوة', addAmountPh: 'المبلغ', amount: 'المبلغ', editEntryTitle: 'تعديل المبلغ',
  needAmount: 'أضف المبلغ أيضًا، مثال: قهوة ١٢٫٥', badAmount: 'هذا المبلغ ليس رقمًا. جرّب مثلًا ١٢٫٥',
  emptyBudget: 'لم تصرف شيئًا بعد. أضف ما تصرفه مع مبلغه، مثال: قهوة ١٢٫٥', emptyBudgetRo: 'لا توجد مصاريف بعد.',
  newMonth: 'ابدأ شهرًا جديدًا', newMonthConfirm: 'حفظ هذه المبالغ ({n}) في السجل مع مجموعها ({total}) والبدء من صفر؟', newMonthYes: 'ابدأ من جديد', newMonthDone: 'تم الحفظ في السجل. تبدأ الميزانية من صفر.',
  noPeriods: 'لا شيء في السجل بعد. عندما تبدأ شهرًا جديدًا، يُحفظ الشهر السابق هنا مع مجموعه.',
  periodTotal: '{total}', periodOf: 'من {limit}', periodCount: '{n}',
  grpBudgets: 'الميزانيات', nSharedBudget: '{name} شارك معك الميزانية {list}', nUnsharedBudget: '{name} أوقف مشاركة الميزانية {list} معك', nBudgetDeleted: '{name} حذف الميزانية {list}',
  dupNameSaved: 'هذا الاسم مستخدم بالفعل، لذلك لم يُحفظ التغيير.',
  noteNeedsTitle: 'أضف عنوانًا لحفظ هذه الملاحظة.', noteNotSaved: 'لم تُحفظ بعد',
  notesListCreated: '«{name}» جاهزة. اكتب أول ملاحظة.',
  tabNotes: 'الملاحظات', newNote: '＋ ملاحظة جديدة', untitled: 'ملاحظة بدون عنوان',
  noNotes: 'لا توجد ملاحظات بعد. اضغط «ملاحظة جديدة» لكتابة أول ملاحظة.', noNotesRo: 'لا توجد ملاحظات هنا بعد.',
  noteTitlePh: 'العنوان', noteBodyPh: 'اكتب ملاحظتك…', noteBack: 'الملاحظات',
  noteSaved: 'تم الحفظ', noteSaving: 'جارٍ الحفظ…', noteOffline: 'محفوظة على هذا الجهاز، وستُرسل عند عودة الاتصال.',
  noteHistory: 'السجل', noteEditedBy: 'آخر تعديل: {name} · {when}', noteCreatedBy: 'أنشأها: {name} · {when}',
  noteConflict: 'عدّل شخص آخر هذه الملاحظة أثناء كتابتك. تم حفظ نصك، ونصه محفوظ في السجل.',
  noteGone: 'تم حذف هذه الملاحظة.', noteDeleted: 'تم حذف الملاحظة.', deleteNote: 'حذف الملاحظة',
  confirmDeleteNote: 'حذف هذه الملاحظة وسجلها؟ لا يمكن التراجع عن ذلك.',
  versionsTitle: 'سجل النسخ', versionsSub: 'كل تعديل محفوظ. اضغط على نسخة لترى ما تغيّر أو لاستعادتها.',
  versionN: 'النسخة {n}', versionCurrent: 'الحالية', versionRestored: 'مستعادة من النسخة {n}',
  restoreVersion: 'استعادة هذه النسخة', versionRestoredMsg: 'تمت استعادة النسخة {n}.',
  showChanges: 'التغييرات', showText: 'النص الكامل', noVersions: 'لا توجد نسخ محفوظة بعد.', firstVersion: 'أول نسخة', noChanges: 'لا تغييرات في النص.',
  actCreated: 'إنشاء «{title}»', actEdited: 'تعديل «{title}»', actRestored: 'استعادة نسخة سابقة من «{title}»', actDeleted: 'حذف «{title}»',
  noActivity: 'لا شيء بعد. ستظهر هنا التعديلات على الملاحظات.', whoWhen: '{name} · {when}', viewOnlyNote: 'يمكنك قراءة هذه الملاحظة دون تعديلها.',
  setupNotFinished: 'الإعداد غير مكتمل.', notSyncing: 'غير متزامن',
  // الإشعارات داخل التطبيق
  inboxTitle: 'الإشعارات', inboxMarkAll: 'تعليم الكل كمقروء', inboxClear: 'مسح الكل', inboxUnread: '{n} غير مقروءة',
  inboxEmpty: 'لا جديد بعد. عندما يشاركك أحد قائمة أو دفتر ملاحظات، أو يضيف أو يشطب أو يكتب شيئًا في ما تشاركونه، ستراه هنا.',
  nAdded: '{name} أضاف {what} إلى {list}', nTicked: '{name} شطب {what} في {list}',
  nNoteCreated: '{name} كتب ملاحظة جديدة «{note}» في {list}', nNoteEdited: '{name} عدّل الملاحظة «{note}» في {list}',
  nNoteRestored: '{name} استعاد نسخة سابقة من «{note}» في {list}', nNoteDeleted: '{name} حذف الملاحظة «{note}» من {list}',
  nSharedList: '{name} شارك معك القائمة {list}', nSharedNotebook: '{name} شارك معك دفتر الملاحظات {list}',
  nRoleEdit: 'يمكنك الإضافة والتعديل.', nRoleView: 'يمكنك العرض فقط.',
  nUnsharedList: '{name} أوقف مشاركة القائمة {list} معك', nUnsharedNotebook: '{name} أوقف مشاركة دفتر الملاحظات {list} معك',
  nListDeleted: '{name} حذف القائمة {list}', nNotebookDeleted: '{name} حذف دفتر الملاحظات {list}',
  nRemoved: '{name} أوقف مشاركة قوائمه ودفاتره معك',
  nMore: '{names} و{n} غيرها', nAnd: ' و', nSep: '، ', nNow: 'الآن',
  // help chat
  themeTitle: 'لون التطبيق', themeHint: 'يُحفظ على هذا الجهاز.', themeIndigo: 'نيلي', themeOcean: 'أزرق', themeSunset: 'مرجاني', themePlum: 'بنفسجي', themeGreen: 'أخضر', themeSet: 'تم تفعيل اللون {name}.',
  helpHow: 'كيف نساعدك؟', helpPopular: 'أسئلة شائعة', helpBrowse: 'تصفّح حسب الموضوع', helpBack: '› المواضيع', helpMore: 'أسئلة ذات صلة', helpCount: '{n} أسئلة', helpCount1: 'سؤال واحد', helpCount2: 'سؤالان',
  helpArea_start: 'البداية', helpArea_lists: 'القوائم والتأشير', helpArea_notes: 'دفاتر الملاحظات', helpArea_budget: 'الميزانيات', helpArea_share: 'المشاركة والصلاحيات', helpArea_notif: 'الإشعارات', helpArea_app: 'التطبيق والحساب والإعدادات',
  helpTitle: 'المساعدة', helpHello: 'اكتب سؤالك بكلماتك، أو اختر موضوعًا من الأسفل.',
  helpQ1: 'كيف أشارك قائمة؟', helpQ2: 'كيف أحدد ما أنجزته؟', helpQ3: 'كيف أسترجع نسخة سابقة من ملاحظة؟', helpQ4: 'كيف أثبّت التطبيق؟',
  helpPh: 'اكتب سؤالك عن التطبيق…', helpSend: 'إرسال', helpThinking: 'جارٍ كتابة الإجابة…',
  busySave: 'جارٍ الحفظ…', busyLoad: 'جارٍ التحميل…', busyWork: 'ما زال العمل جاريًا…', busySlow: 'الخادم يستيقظ الآن، وقد يستغرق ذلك حتى 30 ثانية.',
  signingIn: 'جارٍ تسجيل الدخول…', creatingAccount: 'جارٍ إنشاء حسابك…', sendingReset: 'جارٍ إرسال الرابط…', savingBtn: 'جارٍ الحفظ…', signingOut: 'جارٍ تسجيل الخروج…',
  sharingNow: 'جارٍ المشاركة…', removingNow: 'جارٍ الإزالة…', helpSending: 'جارٍ الإرسال…',
  loadingLists: 'جارٍ تحميل قوائمك…', loadingList: 'جارٍ تحميل القائمة…', loadingNotes: 'جارٍ تحميل الملاحظات…', loadingVersions: 'جارٍ تحميل النسخ السابقة…',
  helpScope: 'يجيب فقط عن الأسئلة المتعلقة باستخدام تيكوايز.', helpTooMany: 'أسئلة كثيرة في وقت قصير. انتظر دقيقة ثم حاول مرة أخرى.',
};

const DICT = { en: EN, ar: AR };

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
  let s = DICT[lang][key] ?? EN[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

// counted phrases ("3 items", "1 item added")
export function itemsCount(n){
  if (!isAr) return n === 1 ? '1 item' : n + ' items';
  if (n === 1) return 'غرض واحد';
  if (n === 2) return 'غرضان';
  if (n >= 3 && n <= 10) return n + ' أغراض';
  return n + ' غرضًا';
}
export function itemsAdded(n){
  if (!isAr) return n + ' item' + (n === 1 ? '' : 's') + ' added to the list ✓';
  return (n === 1 ? 'تمت إضافة غرض واحد' : n === 2 ? 'تمت إضافة غرضين' : 'تمت إضافة ' + itemsCount(n)) + ' إلى القائمة ✓';
}

export function notesCount(n){
  if (!isAr) return n === 1 ? '1 note' : n + ' notes';
  if (n === 0) return 'لا توجد ملاحظات';
  if (n === 1) return 'ملاحظة واحدة';
  if (n === 2) return 'ملاحظتان';
  if (n >= 3 && n <= 10) return n + ' ملاحظات';
  return n + ' ملاحظة';
}

// "1 amount", "3 amounts" (entries in a budget)
export function entriesCount(n){
  if (!isAr) return n === 1 ? '1 amount' : n + ' amounts';
  if (n === 1) return 'مبلغ واحد';
  if (n === 2) return 'مبلغان';
  if (n >= 3 && n <= 10) return n + ' مبالغ';
  return n + ' مبلغًا';
}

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
