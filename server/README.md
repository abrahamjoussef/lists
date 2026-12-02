# Tickwise server

ASP.NET Core (.NET 10) app that serves Tickwise and keeps its accounts and lists in Azure SQL.
Live: https://sharedlists.azurewebsites.net

The app was called Shared Lists until v68 (December 2026). Only the name people see changed: the Azure
resources, web address, database, C# project/namespace (`SharedLists`) and GitHub repository keep their old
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
  `entry.add`, `entry.update`, `budget.close`.
  The server checks who may do what and validates every value; the browser can't write records.
- **Notes lists** (list type `notes`): each note is `.../notes/{id}`; every saved version is kept under
  `.../notes/{id}/versions/v000001…` (the latest 50; one person's saves within 10 minutes share one version), and
  `.../meta/activity` lists who created, changed, restored or deleted which note (the History tab).
- **Budgets** (list type `budget`): the list record may have a `limit` (a number above 0) and a `currency` (up to 6
  characters). Each amount is `.../items/{id}` with `name`, `amount` (kept to 2 decimals, up to a billion either way;
  negative means money back) and `note`; deleting uses `items.remove`. `budget.close` ("Start a new month") files the
  amounts in `.../trips/p-{id}` as `{kind:'period', from, at, total, limit, items}` and empties the budget. A list can't
  change between checklist, notebook and budget.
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
  `Help/HelpTopics.cs` holds the questions, answers and keywords in English and Arabic; the closest topic by keywords
  wins, and a question that matches none gets a polite "I can only help with Tickwise" reply. No AI and no outside
  service, so it costs nothing. `Help:PerMinute` (20) limits questions a minute per account. To change what it says, edit HelpTopics.cs.
- **Admin page** (`Admin.cs`, page `admin/`): numbers (people, sign-ups per day, active people, lists, notebooks,
  notes, shares) and account controls: ban/unban, sign out everywhere, delete an account with everything it owns
  (the admin types the email to confirm). Admins are the emails in `Admin:Emails` (comma separated); it is empty in
  `appsettings.json` and set on Azure as the app setting `Admin__Emails`. Admins can't ban or delete themselves or
  another admin. A ban puts `banned:` in front of the password hash (so no database change was needed) and signs the
  person out; their sign-in then says the account is suspended. Each admin action is kept in `adminlog/{id}` and ban
  reasons in `bans/{uid}` (server only). "Active" comes from sign-in sessions, which are renewed about once a day.
- **Live updates**: SignalR hub at `/hub`. The app watches documents/collections; on a change the server sends the
  path and the app fetches it. `data-store.js` also keeps the last data seen and a queue of unsent actions in
  localStorage, so lists open and can be edited offline.
- **Password reset by email** is built (`/api/auth/reset`) but switched off: `NoEmailSender` is registered until an
  email service is chosen. The app says reset isn't available yet.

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

Deploy:

```bash
dotnet publish server -c Release -o publish && (cd publish && zip -qr ../app.zip .)
az webapp deploy -g rg-sharedlists -n SharedLists --src-path app.zip --type zip
```

Database jobs (`az login` first; your IP must be allowed in the SQL server firewall):

```bash
CS="Server=tcp:sharedlists-sql.database.windows.net,1433;Database=sharedlists;Authentication=Active Directory Default;Encrypt=True"
dotnet run --project tools/DbSetup -- schema "$CS"
dotnet run --project tools/DbSetup -- grant "$CS" SharedLists
dotnet run --project tools/DbSetup -- import "$CS" documents.json accounts.json [--replace-docs]
dotnet run --project tools/DbSetup -- delete-user "$CS" someone@example.com
```
