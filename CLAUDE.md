# CLAUDE.md

**Family Shopping List** (the app's name everywhere in the UI). One shared list per family, installed on each
member's phone as a PWA. Members sign in with Google, join via an invite link, and every item
shows who added it by the member's color.

- Design mockup (canvas): https://claude.ai/artifact/MvEZK1UaXjw3HTA2yPycZt
- Live: https://family-shopping-list.o-vertman.workers.dev

## Commands

```sh
npm run dev                 # app + Worker + local D1 on http://localhost:5173
npm run build               # tsc -b (app, worker, node configs) + vite build
npm run deploy              # build + wrangler deploy
npm run db:migrate:local    # apply migrations/ to the local D1 (.wrangler/state)
npm run db:migrate:remote   # apply migrations/ to production D1
npx wrangler types          # regenerate worker-configuration.d.ts after editing wrangler.jsonc
```

There are no automated tests yet. Check API changes against `npm run dev` with a small Node
script using `fetch` (send an `Origin: http://localhost:5173` header on POST/PATCH/DELETE, see below).
To act as a signed-in user locally, insert a `users` row and a `sessions` row whose `token_hash`
is the SHA-256 hex of a made-up token, then send `Cookie: sid=<token>`. Delete the test rows afterwards.
Give test sessions an `expires_at` more than 30 days ahead; otherwise the server renews them and
re-sets the cookie as HttpOnly, which page scripts can't overwrite when switching test users.

### Routes
`/` list, `/family`, `/profile`, `/join/<token>`. `src/router.ts` is a shared History-API store
(`usePath`, `navigate`, `goBack`). `App.tsx` handles `/join/*` before the family check, so a
signed-out visitor keeps the invite URL through sign-in. API: `worker/family.ts` has
`/api/family/invite` (GET/POST/DELETE, admin only), `PATCH /api/family/me`, and
`/api/invites/:token` (preview) + `/api/invites/:token/join`.

### Client state (`src/useFamilyList.ts`)
The list hook applies each change locally first, then sends it to `POST /api/list/ops` through a
serial queue; the server answers with the full state. It polls `GET /api/list?since=<version>`
every 5 s while visible (and on focus). Poll/ops answers are ignored if a newer local change exists
or if their `version` is older than the state on screen (requests can finish out of order).
Undo/redo entries are `{forward, backward}` op lists; ops carry `addedBy`/`createdAt` so restores
keep the original adder. `FamilyApp.tsx` owns the hook and the filter so they survive navigation
between `/`, `/family`, `/profile` (tiny History-API router in `src/router.ts`).

## Architecture

- `src/` – React 19 + TypeScript app (Vite). `App.tsx` picks the screen from `GET /api/me`:
  401 → Sign in, `family: null` → No family yet, otherwise → The list.
- `worker/` – one Cloudflare Worker (Hono, routes under `/api`). It also serves the built app as
  static assets (`assets.run_worker_first: ["/api/*"]`, SPA fallback for everything else).
- `shared/` – code used by both: API response types and limits (`api.ts`), the 8-color palette (`palette.ts`).
- `migrations/` – D1 (SQLite) schema. Add a new numbered file for changes; never edit an applied one.
- `wrangler.jsonc` – Worker config, D1 binding `DB`, `GOOGLE_CLIENT_ID` var (public, not a secret).

### Auth
Google Identity Services button on the client → ID token → `POST /api/auth/google`. The Worker
verifies it with `jose` against Google's JWKS (issuer, audience = client ID, `email_verified`),
upserts the user by `google_sub`, and sets a 60-day `sid` cookie (HttpOnly, Secure, SameSite=Lax).
Only the SHA-256 of the token is stored in `sessions`; it auto-extends when < 30 days remain.
Protected routes use the `requireUser` middleware (`worker/session.ts`), which sets `c.get("user")`.

Every non-GET request must carry an `Origin` header matching the host (CSRF guard in `worker/index.ts`).

### Data model (see `migrations/0001_init.sql`)
- Timestamps are Unix epoch **milliseconds**. IDs are `crypto.randomUUID()`.
- **One family per person** – partial unique index on `memberships(user_id) WHERE left_at IS NULL`.
- **Unique color per family** – partial unique index on `(family_id, color) WHERE left_at IS NULL`.
  Colors are stored as palette keys (`orange`, `blue`, …), hex lives in `shared/palette.ts`.
- **Admin = the current member with the earliest `joined_at`** (ties by `user_id`). No admin column;
  when the admin leaves, the next-earliest member becomes admin automatically.
- Leaving/removal sets `memberships.left_at` (row kept so their items still show a grey initial).
- `families.version` must be incremented in the same `DB.batch()` as any change to the family's
  items/members, so clients can poll cheaply.
- Items: `added_by` (shown as the big circle) and `updated_by` (small overlapping circle when
  different). The server sets `updated_by` to the requesting user on every change, undo included.
  Item ids are generated on the client so undo can re-insert the same item.
- Invites: at most one per family (`family_id UNIQUE`); revoking deletes the row.
- Item order: `items.position` (REAL, lower = higher up; fractional so a drag inserts between
  neighbours). New items get `max(position) + 1` (bottom, where the "Add an item…" row is). The `move` op changes only `position`
  and does **not** touch `updated_by` – reordering isn't shown as a change.

## Product rules (agreed with the owner)

- One shopping list per family. Concurrent edits: **last write wins**, no conflict handling.
- Tapping an item's circle moves it to "In the cart"; tapping the filled circle of a cart item returns it.
  "Empty cart" deletes cart items. Quick animations (Web Animations API, skipped with reduced motion):
  a ticked row pops its circle, slides out and folds away (`ItemList.toggle`), newly appearing rows fade in,
  with a brief yellow glow only on the first arrival per item per second (a tapped row's glow is
  cancelled before it slides out), and Empty cart slides the cart rows out one after another before deleting.
  A timer fallback applies the change even if the animation never finishes (hidden page).
- Adding an item whose name (trimmed, case- and space-insensitive) is already in "In the list" is
  blocked on the client: the add row shakes, the phone buzzes, the matching row flashes and an
  "Already on the list" hint fades out. Items only in the cart may be added again.
- Tap an item's name (in either list) to edit its text inline or delete it. A tap anywhere outside the
  edited row saves and closes the editor, and does nothing else; drag the ⠿ grip to reorder
  "In the list" (cart is ordered by last change). All of these are undoable.
- List rows are compact (44 px). Items are added from an "Add an item…" row that is the last row of
  "In the list" (no fixed bottom bar), so new items appear at the bottom, just above it.
- Installable PWA: `public/manifest.webmanifest`, `public/sw.js` (network-first pages, cached
  hashed `/assets/`, never caches `/api`). App icon = white wire shopping cart on ink; icons and the
  link-preview image `public/og-image.png` come from `node scripts/make-icons.mjs` (the same cart is
  `src/components/CartMark.tsx` and `public/icon.svg`). `index.html` has Open Graph tags; `og:image`
  is an absolute URL to the workers.dev domain – update it if the domain changes.
  Updates: every build gets an id (`__BUILD_ID__`, also written to `/version.json` by a plugin in
  `vite.config.ts`). `src/update.ts` checks it when the app returns to the foreground (max once a
  minute) and reloads if a newer build is live, so the installed app doesn't stay on an old version.
  A dismissible "Install the app" popup (hidden 30 days after "Not now") shows in a browser tab
  when installing is possible; iOS gets Share → Add to Home Screen instructions.
- Undo/Redo (icon buttons) live in client memory only, for recent edits; never stored in the DB.
- Item text may be Hebrew: render with `dir="auto"` but keep `text-align: left`. All UI text is English.
- No item notes (one line per item). No categories, no dark mode.
- Names can't be empty (Save/Join/Start buttons disabled).
- Filter ("Added by" dropdown next to "In the list · N") applies only to items not in the cart.
- Only the admin sees the Invite panel (WhatsApp share, Copy link, Expires date, Revoke link)
  and can remove members. Any member can edit their own name/color and leave the family.
- Signed in but in no family → "No family yet" screen (start a list, or ask for an invite link).

## Build order / status

1. ✅ Setup: Vite/React, Worker, D1 schema, first deploy
2. ✅ Google sign-in, sessions, `/api/me`, start-screen routing, start a family
3. ✅ The list: add, tick into cart, filter, Empty cart, undo/redo, 5-second polling of `families.version`
4. ✅ Invites (create, WhatsApp share, copy, revoke – admin only), join via `/join/<token>`, profile (name & color)
5. ⬜ Family screen: remove member, leave (admin hand-over is automatic: earliest joined)
6. ⬜ PWA install (manifest, icons, service worker), polish, real-phone testing

## Gotchas

- The local D1 file is keyed by `database_id`; changing it in `wrangler.jsonc` gives you an empty
  local DB – rerun `npm run db:migrate:local`.
- Run npm scripts from the repo root (`C:\Users\User\Documents\FamilyShoppingList`).
- npm 11 `allowScripts` in `package.json` whitelists the install scripts of `workerd` and `esbuild`.
  After upgrading those packages, approve again with `npm install-scripts approve <pkg>`.
- On Windows/Git Bash, non-ASCII text passed inline to `curl -d` gets mangled; send UTF-8 from a
  file (`--data-binary @file.json`) when testing Hebrew.
- The Google button's language follows the user's Google/browser language even with `locale: "en"`.
- Google OAuth client: authorized JS origins must list `http://localhost`, `http://localhost:5173`
  and the production URL. While the consent screen is in Testing mode, only listed test users can sign in.
