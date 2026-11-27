# FamilyShoppingList

A shared family shopping list. Each family member installs it on their phone
(it's a web app that can be added to the home screen), signs in with Google,
and sees the same list. Every item shows who added it by color.

## Stack

- **App:** React + TypeScript, built with Vite. Installable as a PWA.
- **API:** a single Cloudflare Worker using [Hono](https://hono.dev), which also serves the app.
- **Database:** Cloudflare D1 (SQLite). Schema in [`migrations/`](migrations).
- **Sign-in:** Google Identity Services; the Worker verifies the Google ID token
  and keeps a 60-day session cookie.
- **Sync:** last write wins. Phones poll a per-family version number every few seconds.

## Project layout

```
src/         React app
worker/      Cloudflare Worker (API under /api)
shared/      Code used by both (e.g. the member color palette)
migrations/  D1 database schema
```

## Local development

Requires Node.js 20+.

```sh
npm install
npm run db:migrate:local   # create the tables in a local database (.wrangler/)
npm run dev                # app + API on http://localhost:5173
```

`http://localhost:5173/api/health` should return `{"ok":true,"schemaTables":6}`.

## First deploy to Cloudflare

1. Log in once: `npx wrangler login`
2. Create the database: `npx wrangler d1 create family-shopping-list`
3. Copy the printed `database_id` into [`wrangler.jsonc`](wrangler.jsonc).
4. Create the tables: `npm run db:migrate:remote`
5. Deploy: `npm run deploy`

The app is then live at `https://family-shopping-list.<your-subdomain>.workers.dev`.

## Google sign-in setup (needed from step 2)

In Google Cloud Console → APIs & Services → Credentials, create an
**OAuth client ID** of type **Web application** and add these
**Authorized JavaScript origins**:

- `http://localhost:5173`
- your deployed address, e.g. `https://family-shopping-list.<your-subdomain>.workers.dev`

Put the client ID in `GOOGLE_CLIENT_ID` in [`wrangler.jsonc`](wrangler.jsonc). It is public, not a secret.
