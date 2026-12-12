# Jain Jewellers

**Pure. Trusted. Timeless.**

Production-oriented monorepo for a premium Indian jewellery e-commerce and store management platform inspired by the full feature set of Malabar Gold & Diamonds.

## Workspace

- `apps/mobile` - Expo React Native customer app.
- `apps/admin` - React web admin panel.
- `services/api` - Node.js and Express REST API.
- `packages/shared` - Shared brand system, types, seed data and dynamic pricing logic.
- `apps/prototype` - Previous static prototype kept as a visual/reference demo.
- `docs` - Architecture notes and PostgreSQL schema.

## Core Pricing Rule

All gold and silver prices are calculated from shared code:

```ts
Price = (Net Weight * Today's Rate per gram) + Making Charges + Labour + 3% GST
```

The shared implementation lives in `packages/shared/src/pricing.ts`.

## Target Stack

- Mobile: React Native with Expo
- Admin: React and Vite
- Backend: Node.js and Express REST API
- Database: PostgreSQL
- Cache: Redis
- Auth: Firebase Auth
- Payments: Razorpay
- Maps: Google Maps SDK
- Notifications: Firebase Cloud Messaging
- Images: Cloudinary or AWS S3
- Gold feed: GoldAPI or bullion-rate provider with admin override
- AR try-on: Expo Camera first, Banuba or similar SDK later

## Run After Installing Dependencies

```powershell
npm install
npm run dev:api
npm run dev:admin
npm run dev:mobile
```

Copy `services/api/.env.example` to `services/api/.env` before running the API.

On Windows PowerShell, use `npm.cmd` if `npm` is blocked by execution policy.

Quick admin start:

```powershell
.\start-admin.bat
```

Admin URL:

```text
http://127.0.0.1:5174
```

## Admin Sign-in

There is one admin. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 12 characters) where the API runs: `services/api/.env` on your PC, or the environment settings of the host. The account is created when the API starts. To change the email or password, change the setting and restart the API. Never put them in the code.

Everyone else creates a customer account. Customers see products, rates, showrooms and their own orders.

## Product Photos

Sign in as admin, open **Products**, choose **Edit** or **Create new**, and add photos. They are made smaller in the browser and stored in the database, so a backup of the database includes them.

## Deploying

Set `GOOGLE_CLIENT_ID` on the API to turn on the Google sign-in button. The client ID must list the website's address as an authorised JavaScript origin.

The website build also writes a ready-made page for every product, `sitemap.xml` and `robots.txt`, using what the API holds at that moment. Redeploy the website after adding products so Google gets their pages. `SITE_URL` sets the public address on hosts other than Vercel.

The website and the API must be updated together. Set `VITE_API_URL` to the API address when building the website. On its first start, this version of the API moves existing orders and photos into new tables, so back up the database first.

## API Tests

These need an empty throwaway database, never the real one:

```powershell
$env:TEST_DATABASE_URL = "postgresql://..."
npm --workspace services/api test
```

## Module Workflow

Build one module at a time:

1. Auth and profile setup
2. Gold rate API and admin rate management
3. Catalogue and product detail
4. Cart and checkout
5. Orders and invoices
6. Saving schemes
7. Wishlist and price alerts
8. Showrooms and appointments
9. Loyalty program
10. AR try-on and after-sales services

## Current Status

Scaffold is complete:

- Expo app shell with bottom tabs
- Admin panel shell with management modules
- Express API shell with health, catalogue and gold-rate routes
- PostgreSQL schema draft
- Shared dynamic price calculator
