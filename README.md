# Trucking ERP

Dispatch, fleet, driver settlements and accounting for a trucking company.
Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · shadcn/ui · PostgreSQL · Prisma.

## Run it locally

```bash
npm install
cp .env.example .env          # then set AUTH_SECRET to a long random string
npm run db                    # terminal 1: local PostgreSQL on port 5433 (no install needed)
npx prisma migrate deploy     # terminal 2: create tables
npm run db:seed               # load the Premier Transport Group sample data
npm run dev                   # http://localhost:3000
```

`npm run db` runs a real PostgreSQL server via `embedded-postgres` (data in `./pgdata`).
To use your own PostgreSQL instead, point `DATABASE_URL` at it and skip that step.

### Sample logins (password `Password123!`)

| Role | Email |
|---|---|
| Owner / Admin | marcus@premiertransportgroup.com |
| Dispatcher | sarah.j@premiertransportgroup.com |
| Accountant | linda@premiertransportgroup.com |
| Fleet manager | ray@premiertransportgroup.com |
| Driver | dave.driver@premiertransportgroup.com |

With `ENABLE_DEMO_PERSONAS="true"`, the top bar's persona selector and role tabs switch between
these users. **Set it to `"false"` in production.**

## Business rules (where they live)

| Rule | Code |
|---|---|
| Money stored as whole cents; percentages as basis points | `prisma/schema.prisma`, `src/lib/money.ts` |
| Gross = miles × rate per mile (or % of gross); net = gross − fuel advance; margin = rate − gross | `src/lib/pay.ts` |
| HOS warning when hours left < min(11, miles ÷ 55); warns, never blocks | `src/lib/pay.ts` |
| Only Available drivers can be dispatched; pay rate locked at dispatch | `dispatchLoad` in `src/app/actions/loads.ts` |
| Delivery frees the driver at the destination and creates a Due settlement | `transitionLoad` in `src/lib/load-workflow.ts` |
| Every status change, dispatch and payment is audited with user and time | `src/lib/audit.ts` |
| Role permissions | `src/lib/permissions.ts` |
| Dates shown in company time zone (America/Chicago) | `src/lib/dates.ts` |

## Build status

| Phase | Screens | Status |
|---|---|---|
| 1 | Data model, sign-in & roles, app shell, Dashboard, Loads, Dispatch Board, Driver portal | Done |
| 2 | Drivers, Dispatchers, Trucks, Trailers, Brokers & Shippers, Users & Roles | Done |
| 3 | Driver Settlements (pay one / pay all, statements, adjustments, CSV, print), Accounting & AR (invoices, partial payments, factoring, aging), Expenses, Fuel & IFTA | Done |
| 4 | Maintenance, Documents & FMCSA (compliance watchlist + uploads), Reports & Analytics (P&L, fleet/driver/customer/lane, audit log), Settings, My Account | Done |

## Backups and uploaded files

- `npm run db:backup` writes `backups/trucking-erp-YYYY-MM-DD.json` (every table) and keeps 30 days. Schedule it daily with Windows Task Scheduler or cron. Owners can also download a backup from **Settings**.
- Uploaded compliance documents are stored in `./uploads` (override with `UPLOAD_DIR`) and served only to signed-in users with document access. Back this folder up too. On cloud hosting, point `src/lib/file-store.ts` at S3/R2/Blob storage.
- In production, also turn on your PostgreSQL provider's automated daily backups.

## Scripts

`npm run dev` · `npm run build` · `npm run typecheck` · `npm run lint` · `npm run db` · `npm run db:seed` · `npm run db:reset` · `npm run db:backup`
