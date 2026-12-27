# MarketFlow RFQ

A B2B request-for-quotation marketplace with a **live bidding floor**. Buyers post what they need, suppliers send priced quotations, and each one lands on the floor as a tower of slabs. The buyer reorders them by price or speed and awards one. Everything updates live.

![The bidding floor](docs/screenshots/03-bidding-floor.png)

**How to read the floor**

| On screen | Means |
|---|---|
| Tower height (stacked slabs) | The quoted price. Heights start at zero, so they compare fairly |
| Gold line | The buyer's target budget. Anything above it is red |
| Truck | Delivery time: the nearer the striped dock, the sooner |
| Closed crate with `?` | Another supplier's bid. Its price is never sent to you |

| | |
|---|---|
| ![Buyer's lots](docs/screenshots/02-buyer-lots.png) | ![A supplier building a bid](docs/screenshots/07-supplier-floor.png) |

## What it does

**Buyers**
- Post an RFQ with specification, quantity, delivery location, target budget and a deadline.
- Watch bids arrive on the floor, order them by cheapest, fastest or a balance you set, and compare them in the table below it.
- Accept one quotation. That awards the RFQ, closes it to new quotes and automatically rejects the others. Awards are final.
- Close, reopen, or delete an RFQ that has not been awarded.

**Suppliers**
- Browse open RFQs with search, category filter, sorting and pagination.
- See your own tower grow as you type a price, against the buyer's budget, before you send it.
- Send one quotation per RFQ (price, lead time, optional validity, terms).
- Track every quotation and see win rate and price against the buyer's target.

**Everyone**
- Live notifications over WebSockets (new quotation, accepted, not selected).
- Anonymous visitors can read an RFQ, but buyer contact details are hidden until sign-in.

## Stack

| Layer | Technology |
|---|---|
| Web app | React 19, Vite, Tailwind CSS 4, React Router, canvas bidding floor, Nivo charts, Socket.IO client |
| API | Node 22, Express 4, Zod validation, Socket.IO, Helmet |
| Data | PostgreSQL, Prisma 6 (query builder on the `pg` driver adapter) |
| Auth | bcrypt password hashes, signed JWT (HS256), role checks on every route |
| Ops | Docker, GitHub Actions, Render (API) and Netlify (web app) |

## Run it locally

You need Node 22+ and a PostgreSQL database.

```bash
# 1. install
npm run install:all

# 2. configure the API (every option is documented in the file)
cp server/.env.example server/.env
#    set DATABASE_URL; JWT_SECRET is optional in development

# 3. create the tables (also runs automatically when the server starts)
npm run migrate --prefix server

# 4. optional: three demo accounts and a few RFQs
npm run seed --prefix server          # password: Password123!

# 5. start both
npm run dev                           # API :5000, web app :5173
```

Demo accounts (after step 4): `buyer@apexind.com`, `supplier1@globaltech.com`, `supplier2@primepack.com`.

Or run the API and a database in Docker: `JWT_SECRET=$(openssl rand -base64 48) docker compose up --build`, then `cd client && npm run dev`.

## Configuration

The server checks every setting at start-up and prints **all** problems at once if something is wrong.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | production | 32+ random characters. Placeholders and the old published value are rejected |
| `CLIENT_URL` | production | Origin(s) of the web app, comma separated. Used for CORS and sockets |
| `DATABASE_SSL` | no | `require` (default for remote hosts), `no-verify`, `disable` |
| `PORT`, `JWT_EXPIRES_IN`, `TRUST_PROXY`, `LOG_LEVEL`, `BCRYPT_COST`, `RUN_MIGRATIONS` | no | See `server/.env.example` |
| `ALLOW_DEMO_SEED`, `DEMO_PASSWORD` | no | The seed refuses to run in production unless both are set |

Web app: `VITE_API_URL` (for example `https://your-api.onrender.com/api`), set at build time.

## API

All responses are JSON. Errors look like `{ "success": false, "code": "validation_error", "message": "...", "errors": [{ "field", "message" }], "requestId": "..." }`.

| Method and path | Who | Purpose |
|---|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | public | Create an account, sign in (rate limited) |
| `GET /api/auth/me` | signed in | Current user |
| `GET /api/rfqs` | public | Search, filter, sort and paginate RFQs (`limit` max 50) |
| `GET /api/rfqs/:id` | public | RFQ detail. Buyer sees all quotations, supplier sees their own |
| `GET /api/rfqs/buyer/my-rfqs` | buyer | The buyer's RFQs with quotation counts |
| `POST /api/rfqs`, `PUT /api/rfqs/:id`, `DELETE /api/rfqs/:id` | buyer (owner) | Manage an RFQ |
| `POST /api/rfqs/:rfqId/quotations` | supplier | Send a quotation (one per RFQ) |
| `GET /api/quotations/my-quotes` | supplier | The supplier's quotations |
| `PATCH /api/quotations/:id/status` | buyer (owner) | `ACCEPTED` or `REJECTED`, final |
| `GET /healthz`, `GET /readyz` | public | Liveness, and readiness (checks the database and migrations) |

### Business rules

- A supplier can quote once per RFQ (enforced by a database unique index, so two simultaneous requests cannot both succeed).
- Accepting a quotation locks the RFQ row inside a transaction, awards it and rejects the other pending quotations. Two simultaneous accepts produce exactly one winner (tested).
- Awarded RFQs cannot be edited or deleted. Decisions on a quotation cannot be reversed.
- A quotation can only be sent while the RFQ is `OPEN` and before its deadline.

## Security

- Passwords are hashed with bcrypt. Login takes the same time for unknown emails (decoy hash).
- Tokens are verified on every request and the user is re-loaded from the database, so a deleted user's token stops working immediately.
- Strict security headers (Helmet, CSP `default-src 'none'` on the API), CORS allow-list, request body limit, per-IP rate limits.
- Every input is validated with Zod. Sort fields are allow-listed. Database errors never reach the client; 5xx responses are generic and carry a request id that appears in the server log.
- Configuration is validated at boot and secrets are never logged.

## Tests

`npm test` also runs the web app's tests (`client/src/floor/rank.test.js`: the ordering and slab arithmetic behind the floor).

```bash
export TEST_DATABASE_URL=postgresql://postgres@localhost:5432/rfq_test   # throwaway database
npm test                      # 68 API and unit tests against a real Postgres
npm run lint
```

The suite covers auth (including forged and `alg: none` tokens), validation, permissions, the award race, realtime delivery, CORS, a database outage (503, no leak), and migrating a database that already contains awkward legacy data.

## Deploy

**API on Render:** use `render.yaml`. Set `DATABASE_URL` and `CLIENT_URL`; `JWT_SECRET` is generated. Health check is `/healthz`. The first start creates or upgrades the tables. **Take a database backup before the first deploy of this version.**

**Web app on Netlify:** base directory `client`, set `VITE_API_URL`. `client/netlify.toml` handles routing and headers.

## Known limits

- Money is stored as a floating-point number and rounded to cents at the API. Fine for quotations, not for an accounting ledger.
- Rate limiting and live notifications are in memory, so they assume one API instance. Scaling out needs a shared store (Redis) and the Socket.IO Redis adapter.
- The session token lives in `localStorage`, which an XSS bug could read. The strict CSP on the web host is the mitigation; httpOnly cookies would be the next step.
- No password reset or email delivery.
- No file attachments on RFQs.
