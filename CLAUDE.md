# Tickwise

Tickwise (Arabic تيك وايز) is a web app for lists shared with chosen people: checklists, notebooks (notes with
version history), budgets and split costs. Changes show up for every member in real time. Every screen is in
English and Arabic (right-to-left), in light and dark mode, with 16 colour themes. It installs as a phone app (PWA).

- Live: https://tickwise.azurewebsites.net (Azure web app `tickwise`). The old address
  https://sharedlists.azurewebsites.net (web app `SharedLists`, app setting `Site__MovedTo`) forwards there.
- The app was called Shared Lists until v68. Only user-facing names changed: the repo, the C# project and
  namespace (`SharedLists`), the `server/` folder and the Azure resource group keep the old name on purpose.
- More detail: `server/README.md` (how the server fits together) and `tools/README.md` (slides, site, videos, e2e).

## Layout

| Path | What |
|---|---|
| `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest` | The app shell. Plain HTML/CSS/JS, no build step. |
| `scripts/` | App scripts (`app.js`, `data-store.js`, `list-logic.js`, `translations.js`, `themes.js`, ...). |
| `admin/`, `terms/`, `about/` | Admin page, terms page, public website (`about/index.html`), slides (`about/slides/`), demo videos. |
| `server/` | ASP.NET Core (.NET 10) host. `SharedLists.csproj` copies the root pages and `scripts/*.js` into `wwwroot` on build. Changes go through server actions (`server/Actions/`, `POST /api/act/{name}`); the browser can't write records. Data in Firestore when `Firestore__ProjectId` is set, else Azure SQL, else in memory (local runs). |
| `server/Texts/seed/*.json` | Default wording of every user-facing text (pages `app`, `site`, `terms`, `help`, `admin`), EN + AR. Texts are stored in the database and editable on the admin page; add or change defaults here. |
| `tests/` | Node unit tests (`*.test.js`), server tests (`tests/SharedLists.Tests`), browser tests (`tests/e2e`). |
| `tools/` | `demo-video/`, `slides/` (slides + website phone screens), `make-icons.js`, `DbSetup/`. |
| `icons/` | Logo and theme icons (rebuild with `node tools/make-icons.js`). |

## Build and test

Needs Node 22 and the .NET 10 SDK.

```bash
npm ci                                   # Playwright, dev only
npm test                                 # app logic, data store, asset versions, plain language
dotnet test tests/SharedLists.Tests      # server tests (in-memory store)
cd server && dotnet run                  # http://localhost:5080, in-memory data
```

Browser tests need a fresh local server started with a raised sign-up limit and a test admin:

```bash
dotnet build server -v q
(cd server && Auth__AttemptsPerMinute=1000 Admin__Emails=admin@example.com dotnet run --no-build) &
npm run test:e2e
```

- Restart the server before each e2e run, slide or video recording for clean data.
- Front-end edits need `dotnet build` before a run, because the server serves copies of `scripts/`.
- CI (`.github/workflows/tests.yml`) runs all three. A few e2e cases (SHARE-01/03, VER-01, NOTIF-04) are known
  to flake; re-run failed jobs before chasing them.

## Conventions

- **Bump the version everywhere at once.** Every `?v=NNN` in the HTML/JS files and `VERSION` in `sw.js` must
  match (`tests/asset-version.test.js` checks this, and that `APP_SHELL` in `sw.js` has no duplicates and every
  file exists). Each release that changes served files gets a new number; old numbers stay cached forever.
- **Texts**: never hard-code user-facing words. Add a key to `server/Texts/seed/<page>.json` with `en` and `ar`.
  Keep the `{name}` placeholders and use only simple tags (b, strong, em, i, br, span, a).
- **Plain language**: user-facing material (app, site, terms, help, slides, demo video, Test Cases doc) never
  mentions Azure, Firebase, Firestore, SignalR, .NET, SQL, servers, databases or pull requests. Say "secure data
  centres in the EU (Sweden and Finland)" where hosting must be mentioned. `tests/plain-language.test.js`
  enforces this for the seeds (not `admin.json`), slides and video script.
- **Keep the about material current.** When a feature changes what people see, refresh the welcome screen,
  website (`about/index.html` + `site.json`), help topics (`help.json` + `AREAS` in `scripts/help-chat.js`),
  slides (`tools/slides/slide-content.js`, then render), demo videos (`tools/demo-video/`), test counts
  (`tools/slides/test-counts.json`) and the Test Cases doc. Commands are in `tools/README.md`.
- Both languages and both colour modes are checked for every visible change (screenshots EN, AR dark).

## Deploy

Releases are deployed by hand from the owner's Mac after the PR is merged to `main` (Azure CLI signed in there):

```bash
dotnet publish server -c Release -o publish && (cd publish && zip -qr ../app.zip .)
az webapp deploy -g rg-sharedlists -n tickwise --src-path app.zip --type zip
```

Deploy to `tickwise`, not `SharedLists` (that one only forwards). The upload sometimes needs a retry. Only
deploy when the owner has asked for it.
