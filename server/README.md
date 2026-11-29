# Shared Lists server

ASP.NET Core (.NET 10) app that serves Shared Lists and keeps its accounts and lists in Azure SQL.
Live: https://sharedlists.azurewebsites.net

## How it fits together

- **The app** is still the plain HTML/CSS/JS at the repo root. `SharedLists.csproj` copies an explicit list
  of those files into `wwwroot` on build; nothing else from the repo is served.
- **Data** (`Data/`): the app's documents (`users/{uid}`, `ulists/{owner}/items/{id}`, ...) are rows in
  `dbo.Documents` (path + JSON). This keeps the shape the app used on Firestore, so `app.js` only changed its
  imports: `store.js` offers the same functions (`doc`, `setDoc`, `onSnapshot`, ...) over this server.
- **Sharing rules** (`Data/Rules.cs`): a port of the old `firestore.rules`, checked on every read, write and watch.
- **Accounts** (`Auth/`): `dbo.Users` + `dbo.Sessions` (only token hashes are stored). Accounts brought over
  from Firebase keep their uid and password: their Firebase scrypt hash is checked with the project's hash
  settings (`FirebaseHash__*` app settings) and replaced by a standard ASP.NET Core hash on first sign-in.
- **Live updates**: SignalR hub at `/hub`. The app watches documents/collections; on a change the server sends the
  path and the app fetches it. `store.js` also keeps the last data seen and a queue of unsent changes in
  localStorage, so lists open and can be edited offline.
- **Password reset by email** is built (`/api/auth/reset`) but switched off: `NoEmailSender` is registered until an
  email service is chosen. The app says reset isn't available yet.

## Run and test

```bash
dotnet test tests/Server          # server tests (in-memory store)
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
dotnet run --project tools/DbSetup -- import "$CS" firestore.json users.json [--replace-docs]
dotnet run --project tools/DbSetup -- delete-user "$CS" someone@example.com
```
