# CaterPro — Server

**CaterPro** is a catering service management platform where customers explore catering packages with fixed price-per-person and full menus, submit booking requests, track event progress, and **pay in full only after the catering service is completed** (SSLCommerz). Catering managers manage packages, bookings, events and payments. Admins manage the whole platform.

This repository contains the **server (backend API)** of CaterPro. The frontend lives in the [CaterPro Client repository](https://github.com/Jobair-web/CaterPro).

## 🔗 Live Links

| | Link |
|---|---|
| **Live Server (API)** | https://caterpro-server-cm8s.onrender.com |
| **Health Check** | https://caterpro-server-cm8s.onrender.com/api/health |
| **Live Site (Client)** | https://cater-pro-w8mi.vercel.app |
| **Server Repository** | https://github.com/Jobair-web/CaterproServer |
| **Client Repository** | https://github.com/Jobair-web/CaterPro |

> Note: The server runs on Render's free tier, so the first request after inactivity may take ~50 seconds to wake up.

## 👥 Test Accounts

Seeded demo accounts (created by `npm run seed`):

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@caterpro.com` | `Admin@12345` |
| **Manager** | `manager@caterpro.com` | `Manager@12345` |
| **Customer** | `customer@caterpro.com` | `Customer@12345` |

Admin access comes from the database `role` field — there is no admin email in the environment. New registrations always default to **Customer**; managers are created or promoted by Admin only.

## ✨ Key Features

- **JWT + JWKS authentication & RBAC** — BetterAuth (in the client) issues JWTs; this server verifies signature, issuer, audience and expiry against the client's JWKS endpoint using `jose`, then loads the user from the database and enforces role, ownership and active-account checks on every protected route. Unauthenticated requests return `401`, forbidden ones `403`.
- **Server-side package querying** — `GET /api/packages` supports `q`, `category`, `minPrice`, `maxPrice`, `sort`, `page` and `limit`, returning `{ items, total, totalPages, page }`. Menu items are embedded inside packages (no separate menu resource).
- **Strict booking lifecycle** — Pending → Confirmed/Rejected (manager) or Cancelled (customer), then Confirmed → Preparation → In Progress → Completed. No skipping, no going backwards. Booking totals are always computed on the server as `pricePerPerson × guestCount` from the database; client-supplied price, total, status or payment status are never trusted.
- **Pay-after-completion payments (SSLCommerz)** — no quotation, negotiation, advance or partial payment, and managers cannot change per-booking prices or mark bookings Paid. Payment sessions can only start for **Completed** bookings. Success/fail/cancel callbacks and IPN are verified against the SSLCommerz validation API (`val_id`, `VALID`/`VALIDATED` status, BDT currency, exact amount) and processed idempotently with atomic updates, so duplicate callbacks can never create duplicate Paid transactions. There is deliberately **no endpoint that sets `paymentStatus = Paid` manually**.
- **Aggregation analytics** — MongoDB aggregation pipelines power the customer/manager/admin dashboards: monthly revenue, booking status distribution, most popular packages, bookings per manager, awaiting-payment totals and transaction counts.
- **AI Catering Assistant (Gemini)** — recommendations grounded only in real published packages/categories from the database, with exact prices, minimum guests and budget calculations. The Gemini API key is server-only, responses are rate-limited, and unrelated topics are refused.
- **Notifications** — in-app notifications plus email notifications via nodemailer (non-blocking, with a console-log fallback when SMTP is not configured).
- **Security hardening** — Helmet headers, CORS allow-list (including SSLCommerz gateway callback origins), rate limiting, Zod request validation, and soft-archive package deletion so booking history is never broken.

## 🛠️ Tech Stack

- **Runtime:** Node.js + Express + TypeScript
- **Database:** MongoDB with Mongoose
- **Validation:** Zod
- **Auth verification:** `jose` (remote JWKS)
- **Payments:** SSLCommerz (REST API)
- **AI:** Google Gemini (`@google/generative-ai`)
- **Email:** Nodemailer
- **Security:** Helmet, CORS, express-rate-limit

**Main npm packages:** `express`, `mongoose`, `zod`, `helmet`, `cors`, `express-rate-limit`, `dotenv`, `jose`, `nodemailer`, `@google/generative-ai`; dev: `typescript`, `tsx`, `vitest`, `@types/*`

## 🚀 Getting Started (Local)

Prerequisites: Node.js 20+, a MongoDB database (local or MongoDB Atlas), and the [CaterPro client](https://github.com/Jobair-web/CaterPro) for seeding/auth.

```bash
# 1) Clone and install
git clone https://github.com/Jobair-web/CaterproServer.git
cd CaterproServer
npm install

# 2) Configure environment
cp .env.example .env   # fill in the values below

# 3) Run the dev server
npm run dev            # http://localhost:5000  (GET /api/health)

# 4) Seed demo data (client AND server must both be running;
#    seed creates auth users through the BetterAuth sign-up API,
#    then sets roles in the database)
npm run seed
```

The seed creates the admin/manager/customer test accounts above, 5 categories, 8 packages and sample bookings (including Completed + Paid and Awaiting Payment examples).

> ⚠️ Do not re-run the seed against a production database you care about — it resets the seeded bookings and payment proof.

### Environment Variables (`.env`)

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/caterpro?retryWrites=true&w=majority
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:5000
CORS_ORIGINS=http://localhost:3000
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
SSLCOMMERZ_STORE_ID=
SSLCOMMERZ_STORE_PASSWORD=
SSLCOMMERZ_IS_LIVE=false
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="CaterPro <no-reply@caterpro.local>"
CONTACT_INBOX_EMAIL=admin@caterpro.com
```

- `MONGODB_URI` must point to the **same database** as the client.
- `BETTER_AUTH_JWKS_URL`, `JWT_ISSUER` and `JWT_AUDIENCE` are derived from `CLIENT_URL` automatically — only set them if they differ.
- Gemini, SSLCommerz and SMTP values may stay blank for a first local run: the AI returns a friendly `503`, payments cannot start, and emails are logged instead of sent.
- SSLCommerz callback/IPN URLs are built from `SERVER_URL` (`/api/payments/sslcommerz/success|fail|cancel|ipn`), so `SERVER_URL` must be the server's real public URL in production.
- Never commit a real `.env` file; it is gitignored. Only `.env.example` (placeholders) is committed.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Start the production server |
| `npm run seed` | Seed demo users, categories, packages and bookings |
| `npm test` | Run the test suite (Vitest) |
| `npm run typecheck` | TypeScript type checking |

## ☁️ Deployment

The server is deployed on **Render** as a Web Service:

- **Build command:** `npm install --include=dev && npm run build`
  (the `--include=dev` flag is required because `NODE_ENV=production` would otherwise skip TypeScript)
- **Start command:** `npm start`
- **Environment:** the variables above with production values — `NODE_ENV=production`, `CLIENT_URL`/`CORS_ORIGINS` set to the Vercel site URL, and `SERVER_URL` set to this service's own Render URL.
- Pushing to `main` auto-deploys.

## 📁 Project Structure

```
src/
├── config/        # Environment loading and validation
├── controllers/   # Route handlers (bookings, payments, AI, admin, manager, customer)
├── middleware/    # Auth (JWKS/RBAC), error handling, rate limiting
├── models/        # Mongoose models (User, Package, Category, Booking, Transaction, ...)
├── routes/        # API route definitions
├── services/      # SSLCommerz, Gemini AI, notifications/email
├── utils/         # Errors, responses, helpers
├── validators/    # Zod schemas
├── app.ts         # Express app (Helmet, CORS, body parsers)
├── index.ts       # Server entry point
└── seed.ts        # Demo data seeder
```

## 🔒 Security Notes

- Every price, total and status transition is decided on the server from database state — nothing money-related is trusted from the client.
- A booking can only become **Paid** through a validated SSLCommerz callback/IPN; there is no manual override endpoint for any role.
- Secrets (Gemini key, SSLCommerz store password, SMTP credentials) live only in server environment variables and are never exposed to the browser.
