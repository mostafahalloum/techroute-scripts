# سكريبتات TechRoute

تطبيق لكتابة سكريبتات الفيديو وحفظها ومشاركتها مع الفريق. بيتنزّل كتطبيق عالموبايل واللابتوب وبيشتغل بدون نت.

React views, Three.js route, GSAP motion, Barba.js page changes, Cloudflare Pages Functions, D1 (SQL) and KV.

## Code

- `src/scene.js` the 3D route. It sits on the page's `[data-route]` element and stays alive while Barba changes pages.
- `src/main.jsx` start-up, splash, Barba. `src/views.jsx` the pages. `src/store.js` offline-first storage and sync. `src/lib.js` helpers. `shareScript()` shares `/script?id=…` without the member's key; whoever opens it needs their own access.
- `functions/api/[[path]].js` the API. `functions/t/[[path]].js` member links.
- `shared/` code used by both the API and the reminders Worker. `reminders/` that Worker: Pages has no timer, so it runs every 5 minutes on the same D1.
- Attachments: `att` on a script holds links and files; bytes in KV (binding `FILES`), list in D1 `files`, rules in `shared/files.js`.

## Run locally

Needs Node 22 or newer.

```
npm ci
npm run build
```

Copy `.dev.vars.example` to `.dev.vars` and choose any code, then create the local database and start:

```
npx wrangler d1 execute techroute-scripts --local --file migrations/001_start.sql
npx wrangler d1 execute techroute-scripts --local --file migrations/002_reminders.sql
npx wrangler d1 execute techroute-scripts --local --file migrations/003_files.sql
npx wrangler pages dev
```

## Deploy

```
npm run build
npx wrangler pages deploy --project-name techroute-scripts --branch main
npx wrangler deploy -c reminders/wrangler.toml
```

The last command needs a workers.dev subdomain on the Cloudflare account.

- All migrations are already applied to the live database. Never drop or re-create it: it holds the team's scripts.
- The ids in `wrangler.toml` and `reminders/wrangler.toml` name the live D1 and KV. They are not passwords. On another Cloudflare account, create your own and replace them.
- `SETUP_CODE` is a Pages secret, used once to set the admin password. Never commit `.dev.vars`.
