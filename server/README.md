# Tickwise server

ASP.NET Core (.NET 10) app that serves Tickwise. Since 2026-12-08 its accounts and lists live in Firebase's Firestore (project sharedlists-data-t437, see Data/FirestoreDocumentStore.cs and Auth/FirestoreAccountStore.cs; app settings Firestore__ProjectId and Firestore__Credentials). The Azure SQL code is kept as a fallback, used when Firestore__ProjectId is not set.
Live: https://tickwise.azurewebsites.net (Azure web app `tickwise`, same plan and settings as `SharedLists`).
Since v108 the old web app `SharedLists` (sharedlists.azurewebsites.net) runs the same code with the app setting
`Site__MovedTo=https://tickwise.azurewebsites.net`: it forwards every visitor there, swaps its service worker for one
that removes itself and opens the new address, and sends no reminders. New releases go to `tickwise`; `SharedLists` only needs v108 or later.

The app was called Shared Lists until v68 (December 2026). Only the name people see changed: the Azure
resource names, database, C# project/namespace (`SharedLists`) and GitHub repository keep their old
names, because renaming them would break deploys and stored data.

The logo is a gold light bulb (the "wise" in Tickwise) with a shared list inside, each coloured dot a person. Its background comes in five
colour themes (Indigo by default, Ocean, Sunset, Plum, Green), defined in `scripts/themes.js` and picked by each
person under their name › App colour; `node tools/make-icons.js` rebuilds `icons/theme-*.svg`, `icons/icon.svg` and
the PNG icons from those colours. The home-screen icon always uses the default theme.

## How it fits together

- **The app** is still plain HTML/CSS/JS: the pages at the repo root and their scripts in `scripts/`.
  `SharedLists.csproj` copies those files into `wwwroot` on build; nothing else from the repo is served.
- **Data** (`Data/`): the app's documents (`users/{uid}`, `ulists/{owner}/items/{id}`, ...) are rows in
  `dbo.Documents` (path + JSON). `data-store.js` offers the reading functions (`doc`, `collection`, `readDoc`,
  `readCollection`, `listen` for live updates) over this server, plus `act(name, args, ops)` to send an action (ops only say how the screen should look until the server confirms).
- **Changes are server actions** (`Actions.cs`, `POST /api/act/{name}`): `item.add`, `item.update`, `item.tick`
  (also files it in History), `items.remove` (also keeps the names as suggestions), `list.create`, `list.update`,
  `list.dateMain`, `list.delete` (also removes its items, history and everyone's access), `profile.ensure`,
  `profile.rename`, `share.add`, `share.setAccess`, `invite.setAccess`, `invite.remove`, `invites.settle`,
  `member.remove`, for notes lists `note.create`, `note.save`, `note.restore`, `note.delete`, and for budgets
  `entry.add`, `entry.update`, `budget.close`. `home.pin` pins up to ten things, one's own or shared, to the top of
  one's own My pocket (`users/{uid}/home/pins`).
  The server checks who may do what and validates every value; the browser can't write records.
- **Notes lists** (list type `notes`): each note is `.../notes/{id}`; every saved version is kept under
  `.../notes/{id}/versions/v000001…` (the latest 50; one person's saves within 10 minutes share one version), and
  `.../meta/activity` lists who created, changed, restored or deleted which note (the History tab).
- **Budgets** (list type `budget`): the list record may have a `limit` (a number above 0) and a `currency` (up to 6
  characters). Each amount is `.../items/{id}` with `name`, `amount` (kept to 2 decimals, up to a billion either way;
  negative means money back) and `note`; deleting uses `items.remove`. `budget.close` ("Start a new month") files the
  amounts in `.../trips/p-{id}` as `{kind:'period', from, at, total, limit, items}` and empties the budget; `month` ("2027-01", this month or the next) says which month
  starts, kept on the list with `monthFrom` (the day it started). With `pause` no month
  starts: the list is `paused` until a month is started or an amount is added. A list can't
  change between checklist, notebook and budget.
- **Attachments** (`Actions/Actions.Files.cs`, `scripts/attachments.js`): a checklist holds up to 3 files of 10 MB. `.../meta/files`
  lists them and `.../files/{id}-{n}` holds each one in parts. Sent to `POST /api/file`, removed with `file.remove`, and opened
  through an address from `GET /api/file/link` that works for an hour, because a browser can't send the sign-in token itself.
  The server checks each file's size, its kind by name and what is really inside it (`Actions/FileContent.cs`), and lets one
  account add at most `Files:PerHour` (20) an hour and `Files:PerDay` (50) a day. It doesn't scan for viruses.
  Only the kinds in `FileTypes` are taken; web pages and SVG are left out because they could run as the person opening them.
- **Names are unique**: one person's lists and notebooks can't share a name, and notes in one notebook can't share a
  title (ignoring case and extra spaces; an unnamed main list counts as "Main list"). Refused with `duplicate-name`.
- **Reading and sharing rules** (`Data/Rules.cs`): the sharing rules, checked on every read and watch.
- **Accounts** (`Auth/`): `dbo.Users` + `dbo.Sessions` (only token hashes are stored). Accounts imported
  from the app's previous host (Firebase) keep their uid and password: their scrypt hash (stored as `fbscrypt:...`)
  is checked with the old project's hash settings (`ImportedPasswordHash__*` app settings; the older name
  `FirebaseHash__*` is still read) and replaced by a standard ASP.NET Core hash on first sign-in.
- **Terms** (`Auth/Terms.cs`, page `terms/`): sign-up needs the current terms version; each account's agreement is
  kept in `terms/{uid}` (server only).
- **Contact email** shown on the terms page: `Contact:Email` in `appsettings.json`. On Azure it can be changed
  without a release by adding the app setting `Contact__Email` (App Service > Environment variables); that wins over the file.
- **Help chat** (`Help/`, `POST /api/help`, 💬 in the app): answers questions about using Tickwise only.
  Its questions, answers and keywords are texts like any other (page `help`: `{id}.q`, `{id}.a`, `{id}.keys`); the closest
  topic by keywords wins, and a question that matches none gets a polite "I can only help with Tickwise" reply (`offTopic`).
  No AI and no outside service, so it costs nothing. `Help:PerMinute` (20) limits questions a minute per account.
- **Texts** (`Texts/`): every word people see, in English and Arabic, is kept in the database: one document per page,
  `texts/{page}` (pages `app`, `site`, `terms`, `help`, `admin`), holding `{keys: {key: {en, ar, defaultEn, defaultAr, at, by}}}`.
  Admins change them on the admin page (Texts tab); the change shows the next time a page is opened. The default wording
  is in `Texts/seed/{page}.json` (built into the server): at start-up new keys are added, unused ones dropped, and a text
  nobody edited follows the seed, while an admin's edit is kept. To add a text, add it to the seed file. `Texts/PageTexts.cs`
  serves the pages (`/`, `admin/`, `about/`, `terms/`, and `new-password/` with the app's texts) with their texts in `<script type="application/json" id="texts">`
  and the English already inside every empty element marked `data-i18n`, `data-i`, `data-i-html` or `data-t`, so the app's
  offline copy carries its words with it. A change must keep the `{name}` parts the page fills in and may use only simple tags
  (b, strong, em, i, br, span, a). Not in the database: the slide images, the demo videos and their narration, the
  `<meta>` description for search engines, item suggestions and the words used to guess an item's section (`scripts/list-types.js`, `scripts/translations.js`).
- **Admin page** (`Admin.cs`, page `admin/`): numbers (people, sign-ups per day, active people, lists, notebooks,
  notes, shares), account controls (ban/unban, sign out everywhere, delete an account with everything it owns;
  the admin types the email to confirm), the Texts tab and the Admins tab. Admins are kept in the database in `admins/all`
  (`{super: [emails], admins: {email: {at, by}}}`). Super admins add and remove the other admins in the Admins tab. The first
  start with no `admins/all` makes the emails in `Admin:Emails` (comma separated; empty in `appsettings.json`, set on Azure
  as the app setting `Admin__Emails`) the super admins, and those emails always stay super admins so nobody can be locked out. Admins can't ban or delete themselves or
  another admin. A ban puts `banned:` in front of the password hash (so no database change was needed) and signs the
  person out; their sign-in then says the account is suspended. Each admin action is kept in `adminlog/{id}` and ban
  reasons in `bans/{uid}` (server only). "Active" comes from sign-in sessions, which are renewed about once a day.
- **Live updates**: SignalR hub at `/hub`. The app watches documents/collections; on a change the server sends the
  path and the app fetches it. `data-store.js` also keeps the last data seen and a queue of unsent actions in
  localStorage, so lists open and can be edited offline.
- **Email** (`Auth/EmailSender.cs`): the app sends two kinds, both from `Email:From` (`tickwise@incodiya.com`): the "Forgot password"
  link (`/api/auth/reset`, opens the page `new-password/?reset=code` to choose a new password, which also signs in; "Change password" in the account menu asks for the current password instead, `/api/auth/password`) and "Email {name}" in Sharing
  (`/api/share-email`, `ShareEmail.cs`). They go through that mailbox's own mail server. It is off, and the app says so,
  until `Email:Host` is set. Set on the server only (`appsettings.Production.json`, or `Email__Host` and so on), never in the repository:
  `Email:Host`, `Email:Password`, and if they differ from the defaults `Email:Port` (587; 465 also works) and `Email:User`
  (the From address). Also set `Site:Url` (such as `https://tickwise.incodiya.com`), the address used in the emails' links.
  The look is in `Auth/EmailHtml.cs`; the wording is in the texts `resetMail*` and `mail*` (`resetMailBody`, `mailBody` and
  `mailBodyNew` are the plain-text versions, for mail apps that show no design). Limits: 5 password emails an hour to one
  address, `Email:SharesPerHour` (20) sharing emails an hour from one account.

## Run and test

```bash
dotnet test tests/SharedLists.Tests          # server tests (in-memory store)
npm test                          # app logic + client write-semantics tests
cd server && dotnet run           # http://localhost:5xxx, in-memory data (no connection string)
```

## Azure

| What | Name |
|---|---|
| Resource group | `rg-sharedlists` (Sweden Central) |
| App Service plan | `plan-sharedlists`, F1 (free), Linux |
| Web app | `SharedLists` (.NET 10, HTTPS only, system-assigned identity) |
| SQL server | `sharedlists-sql` (Microsoft Entra sign-in only) |
| Database | `sharedlists`, serverless free offer, pauses (doesn't bill) when the monthly free amount is used |

The web app connects with its managed identity (connection string `Sql`, `Authentication=Active Directory Managed Identity`).

Deploy: the live web app is now `tickwise` (https://tickwise.azurewebsites.net; `SharedLists` only forwards there).
Every merge to `main` goes live by itself through `.github/workflows/deploy.yml` (quick tests, build, upload, then it
waits until `/sw.js` shows the new VERSION). To put `main` live again by hand, e.g. from the GitHub app on a phone:
Actions > "Deploy to the live site" > Run workflow.

One-time setup for that workflow: run `bash tools/setup-github-deploy.sh` where `az` is signed in (the Mac, or Azure
Cloud Shell in a phone browser). It makes an app registration that may only deploy to `tickwise`, trusts GitHub's
sign-in token for this repo's `production` environment (no stored password), and saves the repository secrets
`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`.

By hand, if ever needed:

```bash
dotnet publish server -c Release -o publish && (cd publish && zip -qr ../app.zip .)
az webapp deploy -g rg-sharedlists -n tickwise --src-path app.zip --type zip
```

Database jobs (`az login` first; your IP must be allowed in the SQL server firewall):

```bash
CS="Server=tcp:sharedlists-sql.database.windows.net,1433;Database=sharedlists;Authentication=Active Directory Default;Encrypt=True"
dotnet run --project tools/DbSetup -- schema "$CS"
dotnet run --project tools/DbSetup -- grant "$CS" SharedLists
dotnet run --project tools/DbSetup -- import "$CS" documents.json accounts.json [--replace-docs]
dotnet run --project tools/DbSetup -- delete-user "$CS" someone@example.com
```
