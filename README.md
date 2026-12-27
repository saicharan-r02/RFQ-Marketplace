# MarketFlow RFQ

[![CI](https://github.com/saicharan-r02/RFQ-Marketplace/actions/workflows/ci.yml/badge.svg)](https://github.com/saicharan-r02/RFQ-Marketplace/actions/workflows/ci.yml)

A B2B request-for-quotation marketplace with a **live bidding floor**. Buyers post what they need, suppliers send priced quotations, and each one lands on the floor as a tower of slabs. The buyer reorders them by price or speed and awards one. Everything updates live.

**Live demo: [b2b-rfq-marketplace.netlify.app](https://b2b-rfq-marketplace.netlify.app/)**

To try it, create a buyer account, then create a supplier account in a private window. The API runs on a free plan, so the first request after a quiet period can take about a minute. This is a demo: do not enter real business information.

![The bidding floor](docs/screenshots/03-bidding-floor.png)

## Contents

- [Demo](#demo)
- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API](#api)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)
- [Known limits](#known-limits)

## Demo

![MarketFlow RFQ walkthrough](docs/demo.gif)

[Watch as video (MP4)](docs/demo.mp4)

### Screenshots

| Sign in | Buyer's requests |
|---|---|
| ![Sign in](docs/screenshots/01-sign-in.png) | ![Buyer's requests](docs/screenshots/02-buyer-lots.png) |

| Create a request | Open requests for suppliers |
|---|---|
| ![Create a request](docs/screenshots/04-create-rfq.png) | ![Open requests](docs/screenshots/05-open-lots.png) |

| A supplier building a bid | A supplier's bids |
|---|---|
| ![Supplier floor](docs/screenshots/07-supplier-floor.png) | ![Supplier's bids](docs/screenshots/06-my-bids.png) |

<details>
<summary>Mobile view</summary>

![Mobile view](docs/screenshots/08-mobile.png)

</details>

### How to read the floor

| On screen | Means |
|---|---|
| Tower height (stacked slabs) | The quoted price. Heights start at zero, so they compare fairly |
| Gold line | The buyer's target budget. Anything above it is red |
| Truck | Delivery time: the nearer the striped dock, the sooner |
| Closed crate with `?` | Another supplier's bid. Its price is never sent to you |

## Features

**Buyers**

- Post an RFQ with specification, quantity, delivery location, target budget and deadline.
- Watch bids arrive, order them by cheapest, fastest or a balance you set, and compare them in a table.
- Accept one quotation. This awards the RFQ, closes it and rejects the other bids.
- Close, reopen or delete an RFQ that has not been awarded.

**Suppliers**

- Browse open RFQs with search, category filter, sorting and pagination.
- See your own tower grow against the buyer's budget as you type a price.
- Send one quotation per RFQ with price, lead time, optional validity and terms.
- Track every quotation, your win rate and your price against the buyer's target.

**Everyone**

- Live notifications over WebSockets.
- Anonymous visitors can read an RFQ. Buyer contact details are shown only after sign-in.

### Business rules

- A supplier can quote once per RFQ. A unique index in the database enforces this, even for simultaneous requests.
- Accepting a quotation locks the RFQ inside a transaction, so two simultaneous accepts produce exactly one winner.
- Awarded RFQs cannot be edited or deleted, and a decision on a quotation cannot be reversed.
- Quotations are accepted only while the RFQ is `OPEN` and before its deadline.

## Architecture

```mermaid
flowchart LR
    W["Web app<br/>React + Vite<br/>(Netlify)"] -- "REST /api" --> A["API<br/>Express<br/>(Render)"]
    W <-- "Socket.IO" --> A
    A --> D[("PostgreSQL")]
```

| Layer | Technology |
|---|---|
| Web app | React 19, Vite, Tailwind CSS 4, React Router, canvas bidding floor, Nivo charts, Socket.IO client |
| API | Node.js 22, Express 4, Zod validation, Socket.IO, Helmet |
| Data | PostgreSQL, Prisma 6 on the `pg` driver adapter, SQL migrations |
| Auth | bcrypt password hashes, signed JWT (HS256), role checks on protected routes |
| Operations | Docker, GitHub Actions, Render, Netlify |

## Getting started

### Requirements

- Node.js 22 or newer
- PostgreSQL 16 (installed locally, hosted, or through Docker)

### Setup

```bash
git clone https://github.com/saicharan-r02/RFQ-Marketplace.git
cd RFQ-Marketplace

# 1. Install: root tools first, then server and client
npm ci
npm run install:all

# 2. Start a database (skip if you already have one)
docker run -d --name rfq-db -e POSTGRES_PASSWORD=devpass -e POSTGRES_DB=rfq -p 5432:5432 postgres:16-alpine

# 3. Create the settings file, then set this line in server/.env:
#    DATABASE_URL=postgresql://postgres:devpass@127.0.0.1:5432/rfq
cp server/.env.example server/.env

# 4. Optional: add demo accounts and two sample RFQs
npm run seed --prefix server

# 5. Start the API and the web app
npm run dev
```

The web app runs at `http://localhost:5173` and the API at `http://localhost:5000`. Tables are created automatically when the server starts.

Demo accounts created by step 4 (local development only, password `Password123!`):

| Role | Email |
|---|---|
| Buyer | `buyer@apexind.com` |
| Supplier | `supplier1@globaltech.com` |
| Supplier | `supplier2@primepack.com` |

### Run the API with Docker Compose

```bash
JWT_SECRET=$(openssl rand -base64 48) docker compose up --build
cd client && npm run dev
```

## Configuration

The server checks every setting at start-up and reports all problems at once.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | production | At least 32 random characters. Placeholders are rejected |
| `CLIENT_URL` | production | Web app origin(s), comma separated. Used for CORS and sockets |
| `NODE_ENV` | no | `development` (default), `test` or `production` |
| `DATABASE_SSL` | no | `require` (default for remote hosts), `no-verify` or `disable` |
| `PORT` | no | Default `5000` |
| `JWT_EXPIRES_IN` | no | Default `7d` |
| `LOG_LEVEL`, `TRUST_PROXY`, `BCRYPT_COST`, `RUN_MIGRATIONS` | no | See `server/.env.example` |
| `ALLOW_DEMO_SEED`, `DEMO_PASSWORD` | no | Both are needed to seed demo data in production |

The web app has one main setting, `VITE_API_URL` (for example `https://your-api.example.com/api`). It is read at build time, so rebuild after changing it.

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## API

Responses are JSON. Errors have this shape:

```json
{
  "success": false,
  "code": "validation_error",
  "message": "...",
  "errors": [{ "field": "...", "message": "..." }],
  "requestId": "..."
}
```

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/auth/register` | public | Create an account |
| `POST /api/auth/login` | public | Sign in |
| `GET /api/auth/me` | signed in | Current user |
| `GET /api/rfqs` | public | Search, filter, sort and paginate RFQs (`limit` up to 50) |
| `GET /api/rfqs/:id` | public | RFQ detail. A buyer sees all bids on their RFQ, a supplier only their own |
| `GET /api/rfqs/buyer/my-rfqs` | buyer | Your RFQs with quotation counts |
| `POST /api/rfqs` | buyer | Create an RFQ |
| `PUT /api/rfqs/:id`, `DELETE /api/rfqs/:id` | owner | Change or delete an RFQ |
| `POST /api/rfqs/:rfqId/quotations` | supplier | Send a quotation |
| `GET /api/quotations/my-quotes` | supplier | Your quotations |
| `PATCH /api/quotations/:id/status` | owner | Set `ACCEPTED` or `REJECTED` |
| `GET /healthz` | public | Liveness |
| `GET /readyz` | public | Readiness: database reachable and migrations applied |

### Live events

Socket.IO connections require a valid token.

| Event | Sent to |
|---|---|
| `rfq_created` | All suppliers |
| `rfq_updated`, `rfq_deleted` | All signed-in users |
| `new_quotation` | The buyer who owns the RFQ |
| `quotation_status_updated` | The supplier who sent the quotation |

## Security

- Passwords are hashed with bcrypt. Sign-in gives the same answer for an unknown email and a wrong password.
- Tokens are verified on every request and the user is reloaded from the database, so a deleted account loses access at once.
- Helmet security headers, a CORS allow-list, a 50 KB request body limit and per-IP rate limits (10 sign-in attempts and 300 API requests per minute by default).
- All input is validated with Zod, and sort fields are allow-listed.
- Server errors return a generic message with a request id. Details stay in the server log.
- Never commit `.env` files.

## Testing

Tests need a separate, disposable database. Never point them at real data.

```bash
docker exec rfq-db createdb -U postgres rfq_test
export TEST_DATABASE_URL=postgresql://postgres:devpass@127.0.0.1:5432/rfq_test
npm test        # server (68 tests) and web app (8 tests)
npm run lint
```

On Windows PowerShell, use `$env:TEST_DATABASE_URL = "..."` in place of `export`.

The server tests cover authentication, validation, permissions, the award race, live delivery, CORS, database outages and migration of older data. GitHub Actions runs lint, tests and the web build on pushes to `main` and on pull requests.

## Deployment

Back up any data you want to keep before deploying a new version: migrations run when the server starts.

### 1. Database

Any PostgreSQL works, for example Neon or Render Postgres.

### 2. API on Render

Use the `render.yaml` blueprint, or create a web service with these settings:

| Setting | Value |
|---|---|
| Root directory | `server` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/healthz` |

Set `NODE_ENV=production`, `NODE_VERSION=22`, `DATABASE_URL`, `JWT_SECRET` and `CLIENT_URL`. With a Render Postgres **internal** URL, also set `DATABASE_SSL=disable`.

### 3. Web app on Netlify

Set the base directory to `client` and add `VITE_API_URL=https://<your-api>/api`. `client/netlify.toml` handles the build, routing and headers.

### 4. Check

Set `CLIENT_URL` on the API to the exact Netlify address, then open `https://<your-api>/readyz`. It should return `{"status":"ready"}`.

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| "Cannot reach the server" in the web app | `CLIENT_URL` does not match the web app's address, `VITE_API_URL` is wrong, or a free API is still waking up |
| Vite starts on port 5174 | Port 5173 is busy. Add `http://localhost:5174` to `CLIENT_URL` |
| `password authentication failed` locally | Another PostgreSQL may be using port 5432. Run the Docker database on another port, such as `5433` |
| `Connection terminated unexpectedly` on Render | Check that `DATABASE_URL` and `DATABASE_SSL` match (internal URL with `disable`, external URL with `require`) |
| `Invalid configuration` at start-up | The message lists each setting to fix |

## Project structure

```
client/                 React web app
  src/components/       Layout and bidding floor
  src/floor/            Floor drawing and ranking logic
  src/pages/            Screens
server/                 Express API
  src/controllers/      Request handlers
  src/routes/           API routes
  src/sockets/          Live events
  migrations/           SQL migrations
  prisma/               Schema and demo seed
  tests/                API and unit tests
docs/                   Demo video and screenshots
render.yaml             Render blueprint
Dockerfile              API image
docker-compose.yml      Local database and API
```

## Known limits

- Money is stored as floating point and rounded to cents. It is not suitable for accounting.
- Rate limiting and live notifications are held in memory, so the API runs as a single instance. Scaling out needs Redis and the Socket.IO Redis adapter.
- The session token is stored in `localStorage`, which a cross-site scripting bug could read. httpOnly cookies would be the next step.
- There is no password reset, email delivery or file attachment on RFQs.