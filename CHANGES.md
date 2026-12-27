# What changed, and how to apply it

Unzip this folder over your project folder (overwrite when asked), then do the **Delete** list, then the **After pasting** steps.

## READ THIS FIRST: the old deploy erased your live database

The old `render.yaml` ran `npm run seed` on every build, and the old `seed.js` began by deleting all users, RFQs, quotations and notifications. **Every deploy on Render wiped the production database.** The new `render.yaml` never seeds, and the new seed never deletes anything and refuses to run in production unless you explicitly allow it.

Also: the JWT secret was the same text printed in the public `.env.example`. Anyone who had seen the repository could forge a login token for any user.

## Delete these (they are replaced or no longer used)

| Path | Why |
|---|---|
| `client/src/components/Navbar.jsx` | Replaced by `AppShell.jsx` |
| `client/src/components/QuoteComparisonChart.jsx` | Replaced by the bidding floor (`Floor.jsx`) |
| `docs/screenshots/03-compare-quotations.png`, `02-buyer-dashboard.png`, `05-supplier-marketplace.png`, `06-supplier-quotations.png`, `07-mobile.png` | Only if you pasted my earlier zip: old design |
| `server/src/lib/prisma.js` | Replaced by `server/src/lib/db.js` |
| `server/src/middleware/errorHandler.js` | Replaced by `server/src/middleware/core.js` |
| `server/src/routes/authRoutes.js`, `rfqRoutes.js`, `quotationRoutes.js` | Replaced by one `server/src/routes/index.js` |
| `server/prisma/dev.db` | Old SQLite file. Not used, and it should not be in the project |
| `public/` (the nine old screenshot `.png` files) | Showed the old design. New ones are in `docs/screenshots/` |

Keep your own `server/.env` and update it (see below). Never commit it.

## After pasting

1. **Back up your Neon/Postgres database.** The first start applies two migrations. The first only creates missing tables and indexes. The second repairs bad rows (unknown statuses) and adds constraints and a one-accepted-quote-per-RFQ index. Both are safe on the existing database, but back up anyway.
2. **Rotate the secrets.** The old JWT secret is public: set a new one, which signs everyone out (expected). Also change the Neon database password, because the `.env` you shared contained the connection string.
   ```
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
3. Update `server/.env` (see `server/.env.example`): `DATABASE_URL`, `JWT_SECRET` (32+ chars), `CLIENT_URL` (your Netlify origin).
4. Install: `npm run install:all` (uses `npm ci`; the lock files are included). Then `npm run lint` and `npm test` (tests need `TEST_DATABASE_URL` pointing at a **throwaway** database, never your real one).
5. **Render:** set `DATABASE_URL`, `CLIENT_URL` and a new `JWT_SECRET` in the dashboard. The service now builds with `npm ci` and starts with `npm start`, health check `/healthz`.
6. **Netlify:** set `VITE_API_URL` to `https://<your-render-service>.onrender.com/api` and redeploy.

## Files

**REPLACED:** every file in `server/src/`, `server/prisma/schema.prisma`, `server/prisma/seed.js`, `server/package.json` and lock, `client/src/**` (all pages, components and contexts), `client/index.html`, `client/netlify.toml`, `client/public/favicon.svg`, `client/package.json` and lock, `Dockerfile`, `render.yaml`, `package.json` and lock, `.gitignore`, `.env.example`, `README.md`.

**NEW:** `server/migrations/001_baseline.sql`, `002_integrity.sql`, `server/scripts/migrate.js`, `healthcheck.js`, `server/eslint.config.js`, `server/.env.example`, `server/tests/**` (68 tests), `client/.env.example`, `client/src/components/{AppShell,AuthLayout,Floor,LotCard,Logo,chartKit}.jsx`, `client/src/floor/{FloorCanvas.js,rank.js,rank.test.js}`, `client/src/lib/format.js`, `.dockerignore`, `docker-compose.yml`, `.github/workflows/ci.yml`, `docs/screenshots/*`, this file.

## Behaviour changes you will notice

- **Accepting a quotation is final.** It awards the RFQ and rejects the other pending quotations in one transaction. Before, several quotations could be accepted for one RFQ.
- Awarded RFQs cannot be edited or deleted.
- Anonymous visitors no longer see the buyer's email and phone.
- Login failures and expired tokens return `401` (before, some returned `403`). Role problems still return `403`.
- API error body changed to `{ success, code, message, errors[], requestId }`. Validation problems are `422` with one entry per field.
- `GET /api/rfqs` page size is capped at 50.
- The "Quick 1-Click Login" buttons with a hard-coded password are gone.
- `prisma` moved to `dependencies`, because the CLI runs at install time (`postinstall`). Prisma now runs in `engineType = "client"` mode with the `@prisma/adapter-pg` driver adapter. The query API is unchanged.
- Tables are created and upgraded by the app's own migration runner at start-up (`schema_migrations` table, advisory lock so two instances cannot race). You do **not** need `prisma db push` any more.

## Design: the live bidding floor

- **Floor** (RFQ page): every quotation is a tower of slabs (height = price, from zero) with a truck for delivery time, under a gold budget line. Cheapest, Balanced, Fastest and a slider reorder the towers. New bids drop in live, and awarding stamps the winner and fades the rest.
- **Suppliers** see their own tower build as they type. Other bids are closed crates: the server never sends their prices, exactly as before.
- **Lists** are "lot" cards with a small version of the floor. The create form previews the card suppliers will see.
- The floor is a picture, so every bid is also in a table with the same order and the same Accept and Reject buttons, usable by keyboard. Animation is off when the system asks for reduced motion.
- New top bar, new colours and logo. Font: Archivo, loaded from the app itself.
- Web dependency security warnings fixed (`npm audit`: 0 in `client`).

No API or database change for the new design.

## What was checked

- 68 API and unit tests pass against a real PostgreSQL 16, and 8 web tests for the floor's ordering arithmetic. ESLint and `oxlint` are clean, and the client builds.
- Real Chrome against the real API and database: sign in, buyer's lots, three bids arriving live on an open floor, award, a supplier typing and sending a bid, anonymous view. No page errors. Widths 1360, 390 and 320 px with no sideways page scroll.
- Phone emulation: tapping a tower selects it, and swiping up on the floor scrolls the page.

## What was NOT checked

- The Docker image build and `docker compose up` (no Docker available here).
- The GitHub Actions workflow (it mirrors the commands that were run locally).
- Render, Netlify and Neon themselves. TLS to a remote database (`DATABASE_SSL=require`) was not exercised.
- A real phone.

## Known advisories

`npm audit` in `server/` still reports 5 high items: `zod` 3 (memory use when validating very large collections; this API validates none), and two packages inside the Prisma command-line tool. Clearing them needs major upgrades (Zod 4, a newer Prisma), which I did not do.
