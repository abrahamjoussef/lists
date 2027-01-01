# Tickwise — Test Cases

Every browser test case, by area. Each id matches a test in `tests/e2e/` (run them with `npm run test:e2e`, see `tools/README.md`).
This file is written by `node tools/test-cases.js`; `npm test` fails if it is out of date.

161 cases in 45 areas.

## Welcome screen

| Id | What is checked |
|---|---|
| WEL-01 | welcome screen: a short intro and sixteen short features, notebooks, budgets, split costs, the weight tracker, money collections, savings circles, reminders, contacts, photos and My pocket among them |
| WEL-02 | welcome screen switches to Arabic, right to left |
| WEL-03 | "Get started" opens sign-up and "I already have an account" opens sign-in |

## Accounts and sign-in

| Id | What is checked |
|---|---|
| AUTH-01 | sign-up refuses a short name and mismatched passwords |
| AUTH-03 | sign-up needs the Terms ticked; the links open the terms page; sign-in has no box |
| AUTH-04 | the terms page and sign-up box in Arabic |
| AUTH-02 | sign out, then sign in again; a wrong password is refused |
| AUTH-06 | "Forgot password?" emails a link from tickwise@incodiya.com; it opens a page of its own to choose a new password, which signs in |
| AUTH-07 | the new password page in Arabic, and without a link |
| AUTH-08 | "Change password" in the account menu: current password, then the new one; this phone stays signed in, the others don't |
| AUTH-05 | signing in or opening the app never shows a made-up "Main list" before the person's own lists arrive |

## Items

| Id | What is checked |
|---|---|
| ITEM-01 | quantity and description are read from what you type, and items get sections |
| ITEM-03 | units: "2 kg rice" shows 2 kg, + adds 1 kg, grams step by 100, the edit sheet changes amount and unit, History keeps it |
| ITEM-02 | tap an item to edit its name and description |

## Repeating items

| Id | What is checked |
|---|---|
| REPEAT-01 | a weekly item waits under Coming back once ticked, then is back on the list a week later; History keeps it |
| REPEAT-02 | an item can repeat on chosen days of the week and comes back on the next of them |

## Templates

| Id | What is checked |
|---|---|
| TPL-01 | save a list as a template, start a new list from it with the same items, then delete the template |

## Recipes

| Id | What is checked |
|---|---|
| RECIPE-01 | paste a recipe: its ingredients become items, and ones you have can be left out |

## Offline

| Id | What is checked |
|---|---|
| OFF-01 | items added offline show at once, wait on the phone with an Offline pill, and reach the other person once back online |
| OFF-02 | when Tickwise can’t be reached, a first-time visitor sees a friendly page in their language, and Tickwise opens by itself once it is back |
| OFF-03 | someone who has opened Tickwise before gets the app or the friendly page, never the technical error, when it can’t be reached |

## Ticking off

| Id | What is checked |
|---|---|
| TICK-01 | ticking in Shop mode moves items to the cart and fills the bar |

## History

| Id | What is checked |
|---|---|
| HIST-01 | ticked items show in History and can be added again |

## + New

| Id | What is checked |
|---|---|
| NEW-01 | one + New button offers a list, a notebook, a budget, split costs, a weight tracker, a money collection, a savings circle, contacts or reminders |
| NEW-02 | a to-do list gets its own sections, tick tab name and suggestions |
| NEW-04 | a new notebook stays open when a list read made before it arrives late |
| NEW-03 | a second list or notebook with the same name is refused |

## Notebooks

| Id | What is checked |
|---|---|
| NOTE-01 | a note saves itself as you type and shows in the notebook |
| NOTE-02 | a note needs a title, and titles are unique in a notebook |
| NOTE-03 | deleting a note asks first and logs it in History |
| NOTE-04 | "Note deleted." and "Notebook deleted." show, then go away on their own |
| NOTE-05 | in Arabic, deleting a list says so and the message goes away |
| NOTE-11 | a long note grows with its text: the line being typed stays above the formatting bar, and the buttons come after the text |
| NOTE-12 | on a tablet with the keyboard up, the whole note card fits in what can be seen and the dimmed background covers the rest |

## Sharing

| Id | What is checked |
|---|---|
| SHARE-01 | share a notebook; the other person edits a note and it arrives live |
| SHARE-MAIL-01 | "Email them" in Sharing sends the email from the app itself and never opens your mail app |
| SHARE-02 | the share box ticks the open list, and lists and notebooks are grouped |
| SHARE-03 | view-only access says whose it is, shows a banner and hides the add bar |
| SHARE-04 | an invite for someone without an account turns into access when they sign up |
| SHARE-05 | per-person None / View / Edit changes and Remove take effect |
| SHARE-06 | Sharing has People and My things tabs: each thing shows who can open it, and someone can be added from there |
| SHARE-07 | with nothing to share, Share with someone says so and offers to make something, instead of adding a person who can open nothing |
| SHARE-08 | with nothing to share while looking at someone else’s lists, the button goes to my own pocket first |

## Version history

| Id | What is checked |
|---|---|
| VER-01 | version history shows who changed what, and restore brings an old version back |
| VER-02 | the notebook History tab lists created and edited notes |

## Formatted notes

| Id | What is checked |
|---|---|
| RICH-01 | a note can have a heading, bold words, bullets, a checklist and colours, and keeps them after a reload |
| RICH-02 | History shows formatted text, says when only the formatting changed, and restore brings the old look back |
| RICH-03 | pasted text keeps bold and lists but never pictures, links or scripts |
| RICH-04 | Arabic: the bar is in Arabic, checklist boxes sit on the right, a reader sees the look but no bar, and an older plain note still reads line by line |

## Top bar and people toggle

| Id | What is checked |
|---|---|
| PEOPLE-01 | the top bar and the people toggle: Me plus the 2 people opened last, "+N" opens everyone with a search box |

## Top bar

| Id | What is checked |
|---|---|
| TOP-01 | the top bar stays at the top of the screen while a long list scrolls, with the list title just under it |

## Long lists

| Id | What is checked |
|---|---|
| RAIL-01 | a long list: the title shrinks to one line, a coloured section rail follows the scroll and jumps on tap |

## Going back

| Id | What is checked |
|---|---|
| BACK-01 | a long list scrolled down: the slim title has a back button to My pocket, as the list bar has gone up out of sight |

## No flicker

| Id | What is checked |
|---|---|
| FLICK-01 | scrolling down a short list on an iPhone: the title shrinks once and the page keeps going down, no jumping back to the top |
| FLICK-02 | a short page can be scrolled to its end: the page is never shorter for a moment while the title shrinks (Safari then jumps back up) |
| FLICK-03 | iPhone keyboard up, scrolling back up from the end of the page: the tabs stay away, the add bar stays on the keyboard, and the page keeps its length |

## My pocket (home page)

| Id | What is checked |
|---|---|
| HOME-01 | the home page (My pocket) lists every list, notebook and budget with filter chips and search inside; a tap opens one, ‹ comes back, ⋯ manages it |
| HOME-03 | lists other people share with me show in My pocket under Shared with you, and open in their space |
| HOME-07 | lists shared with me show at once from the copy on this phone, and one slow list never holds back the others |
| HOME-04 | the View menu changes how My pocket looks, sorts it, and is remembered |
| HOME-05 | choosing a kind in My pocket shows a + beside its name that makes one of that kind, in every layout; All, Shared with you and Archived have none |
| HOME-08 | each kind in My pocket has its own sort, beside its name: it is remembered, leaves the other kinds alone, and the View menu replaces it |
| HOME-09 | Arabic: the sort button fits beside the + on a small phone |
| HOME-10 | what others share is grouped by kind, each with its name and count, in every layout that groups |
| HOME-11 | pin my own and shared things to the top of My pocket: from ⋯, from the pin beside a shared name, or several at once; kept in the account |
| HOME-12 | at most ten things are pinned: then the others wait until one is unpinned; also in Arabic on a small phone |
| HOME-13 | my own things have the pin beside their name too, whatever the kind; the row still fits a small phone |
| HOME-06 | Arabic: the + of a chosen kind sits at the left end of its heading, is big enough to tap and fits a small phone |
| HOME-02 | the home page shows 20 at a time with Previous and Next |

## Dates

| Id | What is checked |
|---|---|
| DATE-01 | creation dates: on each My pocket row, on items, budget entries and note cards, and in full when an item is opened |

## Search

| Id | What is checked |
|---|---|
| SRCH-01 | search finds items in the open list and lists by name |
| SRCH-02 | the search box shows only when there is something to search |

## Language

| Id | What is checked |
|---|---|
| LANG-01 | the app works in Arabic: right to left, Arabic digits, + New menu |

## Colours, light and dark

| Id | What is checked |
|---|---|
| THEME-01 | the App colour page offers thirty colours; the choice changes the app and its preview, and stays after a reload |
| THEME-04 | the App colour page shows a small picture of the app; Light / Dark / Auto changes the page and stays after a reload |
| THEME-02 | in Arabic the colours have Arabic names |
| THEME-03 | in every colour, light and dark, the budget bar keeps its own green / orange / red and stays readable |

## Account menu

| Id | What is checked |
|---|---|
| MENU-01 | the account menu: edit the name in place, pick a language; Sharing and + New stay put beside the list switcher |

## Lists

| Id | What is checked |
|---|---|
| LIST-01 | the owner can delete their only list, and an empty account offers + Create your first one, naming all four kinds |
| LIST-02 | a new account starts with no lists, notebooks, budgets or split costs, even after a reload |
| LIST-03 | in Arabic, a new account starts empty and can begin with a notebook |

## Notifications

| Id | What is checked |
|---|---|
| NOTIF-01 | sharing a list tells the other person: the bell shows 1, the panel says who and what |
| NOTIF-02 | sharing a notebook says notebook, and view-only says so |
| NOTIF-03 | items added in a row are one notification for the owner; mark all as read clears the badge |
| NOTIF-04 | a new note opens from its notification |
| NOTIF-05 | Arabic: the panel reads right to left in Arabic |

## Giving items to people

| Id | What is checked |
|---|---|
| ASSIGN-01 | give an item to someone on the list: they see "Me" on it and get a notification |

## Budgets

| Id | What is checked |
|---|---|
| BUD-08 | new categories, show only one category, and amounts left out of the totals for everyone |
| BUD-01 | a budget adds up amounts, shows what is left of the limit and turns red when over |
| BUD-04 | a note compares spending with the month: on track in green, faster than planned in orange, over the limit in red, with the normal spend by today |
| BUD-11 | scrolling a budget with a long name: no empty gap under the title on the way down or back up, and spent, left and the bar stay in sight |
| BUD-02 | starting a new month keeps the amounts in History with their total |
| BUD-12 | starting a new month before this one ends moves the budget to the next month |
| BUD-13 | a budget stays on its month once it is over, with how it ended and a button that starts the next |
| BUD-14 | when a month is over: move it to History without a new month, or archive the budget; an editor cannot archive |
| BUD-07 | categories with a pie chart, a category picked while adding, and export to Excel; no "who paid" in a budget |
| BUD-03 | a shared budget: an editor adds an amount, the owner sees the new total and is told; a viewer cannot add |

## Help

| Id | What is checked |
|---|---|
| HELP-08 | the help panel: ask box, popular questions, topics by area, then a conversation with a way back |
| HELP-09 | the help panel covers what came in v94-v97: archive, due dates and repeats, phone notifications, units, recipes, templates, photos and budget breakdown |

## Website

| Id | What is checked |
|---|---|
| SITE-01 | the website: menu, the nine tools, feature rows with app screens, grouped questions, footer; Arabic swaps the screens |

## Split costs

| Id | What is checked |
|---|---|
| SPLIT-01 | split costs: the answer on top, add an expense with a form, who owes what, start a new split |
| SPLIT-02 | split costs everywhere in My pocket: the subtitle, its own section and chip in all six layouts, search inside, archive and restore |
| SPLIT-03 | shared split costs: the share box has a Split costs group, the bell says split costs, and they show under Shared with you |
| SPLIT-04 | Arabic: My pocket names split costs, and help has its own Split costs area |
| SPLIT-05 | split costs: split an expense between only some people, settle up with one person, record a payment |
| SPLIT-06 | Arabic: the answer on top, the expense form and settling up read right to left |

## Scrolling

| Id | What is checked |
|---|---|
| SCROLL-01 | with a pop-up open the page behind it does not scroll; the pop-up itself still does |

## Archive

| Id | What is checked |
|---|---|
| ARCH-01 | the owner archives a list: it leaves My pocket, waits under Archived read-only, and comes back when restored |
| ARCH-02 | a shared list the owner archives leaves the other person's My pocket too and opens read-only from Archived |
| ARCH-03 | Arabic: a notebook can be archived and restored from its sheet |

## Due dates

| Id | What is checked |
|---|---|
| DUE-01 | list items have no due date or reminder: times are for the Reminders page |

## Reminders

| Id | What is checked |
|---|---|
| REMIND-01 | one built-in Reminders page: + New > Reminder writes one straight away, nothing to create first |
| REMIND-02 | a reminder can come again every so often, from a preset or any number of minutes, hours, days or weeks |
| REMIND-03 | repeats can stop at a time: every 15 minutes from 7 pm until 8 pm |
| REMIND-05 | the whole reminder can come back: every 15 minutes from 7 pm until 8 pm, every week; ticked, it waits for next week |
| REMIND-04 | one reminder can be shared: it lands on their Reminders page, only its sender changes it |

## Phone notifications

| Id | What is checked |
|---|---|
| PUSH-01 | phone notifications turn on and off from the account menu |

## Photos

| Id | What is checked |
|---|---|
| PHOTO-01 | a photo on an item shows as a thumbnail; it opens full size for people on the list, and can be removed |
| PHOTO-02 | a note can have photos: they show in the note and on its card |

## Contacts

| Id | What is checked |
|---|---|
| CONTACT-01 | contacts are an A to Z address book: add people, find them by name, company or number, and call from the row |
| CONTACT-02 | a contact’s page shows every detail with call, WhatsApp, email and map links, and a file for the phone’s contacts |
| CONTACT-03 | changing a contact saves it for good, and deleting one takes a second tap |
| CONTACT-04 | the front and back of a business card: added with the contact, seen full screen, and removed one at a time |
| CONTACT-05 | shared contacts show changes at once; someone who can only view can call and save, not change |
| CONTACT-06 | in Arabic, in dark and on a small phone nothing runs off the side, and numbers read left to right |
| CONTACT-08 | a contact’s page scrolls evenly: the title that is hidden there does not keep changing size |
| CONTACT-09 | the contact form fits the screen and scrolls: its title, every box and Save can all be reached on a phone |
| CONTACT-07 | + New, then Contact opens the form with no list to make first, and everyone added joins the one list of people |
| CONTACT-12 | labels: written once and picked after that, shown on the person, and a tap on one shows only its people |
| CONTACT-13 | a contacts list from before labels: its name is the label of those in it, it can be taken off, and new people do not get it |
| CONTACT-10 | contacts have no list in between: the people show in My pocket in every layout, a tap opens the person, and ‹ comes back to the same place |
| CONTACT-11 | contacts I share say who has them, under the people; the list opens from there, and what others share stays under Shared with you |

## KEYB

| Id | What is checked |
|---|---|
| KEYB-01 | iPhone keyboard up in the contact form: it stays above the keyboard, scrolls from its title to Save, and keeps the box being typed in in sight |
| KEYB-02 | iPhone keyboard up in the other forms: their last button can be reached above the keyboard |
| KEYB-03 | a new form puts the cursor in its first box, but never takes it from another box someone is typing in |

## Attachments

| Id | What is checked |
|---|---|
| FILE-01 | a list holds up to three attachments: a PDF, a photo and a Word file; the strip says how many and Add goes when it is full |
| FILE-02 | someone the list is shared with sees a new attachment at once and opens it; view only cannot add or delete; an editor can |
| FILE-03 | a file that is too big, empty, of another kind or not what its name says is refused with the reason, and the list stays as it was |
| FILE-04 | Arabic: the attachments strip and its pop-ups read right to left and fit a small phone |
| FILE-06 | on an iPhone, Choose a file opens Files at once and Choose a photo takes documents too; the picker stays on the page until a file is chosen |

## Weight tracker

| Id | What is checked |
|---|---|
| WEIGHT-01 | weight tracker: weigh-ins, progress to the goal, chart, edit the date |
| WEIGHT-02 | weight tracker in Arabic, in lb, gaining, shared view only |

## Money collections

| Id | What is checked |
|---|---|
| COLLECT-01 | collect money: people by name, cash or a transfer from their bank to mine, paid or still to pay, totals by where received |
| COLLECT-02 | collect money shared: an editor picks themself, the owner is told, view only cannot add |
| COLLECT-03 | Arabic: the money collection reads right to left |

## Savings circle

| Id | What is checked |
|---|---|
| CIRCLE-01 | savings circle: add people, move turns, start, tick payments, hand over the pot round by round |
| CIRCLE-02 | savings circle shared: an editor marks payments, the owner is told, view only just looks |
| CIRCLE-03 | Arabic: the savings circle reads right to left |
| CIRCLE-05 | savings circle: someone leaves before their turn, gets their payments back, and the rounds close up |
| CIRCLE-06 | savings circle: leaving after receiving the pot still owes the rest, a paid-up leaver comes off the pots to come, and a new person can take a place |
| CIRCLE-08 | savings circle: someone joins after the start, takes an open turn and catches up on earlier rounds |
| CIRCLE-09 | the savings circle form fits an iPhone: the date stays inside, the note has room, and a tall form scrolls |

## Admin page

| Id | What is checked |
|---|---|
| ADM-01 | the Admin item shows in the user menu only for admins; others are turned away from the page |
| ADM-02 | numbers and the people list show a new person with their lists and budgets |
| ADM-03 | ban signs the person out and they see why at sign-in; unban lets them back |
| ADM-04 | delete asks for the email, then the account and its lists are gone |
| ADM-05 | admins can’t ban or delete themselves; the page works in Arabic |
| ADM-06 | an admin changes a text in the Texts tab, visitors see it, and it goes back to the original |
| ADM-07 | a super admin adds an admin who can then open the page, and removes them again |
| ADM-08 | a super admin resets a password (typed, or made and shown once); the person is signed out; other admins don’t see it |
| ADM-09 | the side menu and Overview say who you are and what you can do; “See who” opens the right people; it fits a phone |
