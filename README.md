# ShelfWatch

ShelfWatch helps retail teams pull products before they expire. Staff scan a barcode, set a pull date, and see what needs to come off the shelf today.

## Features

- **Barcode scanning:** phone camera or typed number, with product details looked up from Open Food Facts, openFDA, USDA FoodData Central and UPCitemdb.
- **Pull lists:** overdue, today and upcoming items. Mark items pulled (with quantity) or skipped, or delete them, all with undo.
- **Manager overview:** team activity, on-time rate, units pulled and upcoming workload.
- **Team access:** staff join by QR code with approval from a manager or moderator, then unlock their own phone with a PIN. The manage pages also require a password.
- **Product corrections:** anyone can suggest a fix; managers and moderators approve or dismiss it.

## Tech stack

- Next.js 16 (App Router), React 19, TypeScript
- PostgreSQL with Prisma 7
- Tailwind CSS 4, shadcn/ui
- TanStack Form, Zod
- Vitest

## Getting started

You need Node.js 20.19+, 22.12+ or 24+, and a PostgreSQL database.

```bash
git clone https://github.com/RanokRaihan/shelf-watch.git
cd shelf-watch
cp .env.example .env        # then set DATABASE_URL
npm install                 # also generates the Prisma client
npx prisma migrate deploy   # creates the tables
npm run dev
```

Open http://localhost:3000 and create a store to get a manager account.

The camera needs HTTPS or localhost. To scan from a phone on your network, run `npm run dev:https`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `APP_URL` | In production | Public address used in join links, QR codes and password reset emails |
| `RESEND_API_KEY` | In production | Sends account emails through Resend; without it, dev prints them to the console |
| `EMAIL_FROM` | In production | Sender address, on a domain verified in Resend |
| `OPENFDA_API_KEY` | No | Raises the openFDA daily lookup limit |
| `USDA_FDC_API_KEY` | No | Turns on USDA FoodData Central lookups |
| `TEST_DATABASE_URL` | No | Separate, disposable, migrated database for the database tests |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run dev:https` | Start the dev server over HTTPS |
| `npm run build` | Build for production |
| `npm start` | Run the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the tests; database tests are skipped without `TEST_DATABASE_URL` |
| `npm run products:relookup` | Retry product lookups that failed or found nothing |

## Project structure

```
app/          Routes and layouts
actions/      Server actions, which only call lib/
components/   UI, grouped by feature
lib/          Database and business logic
prisma/       Schema and migrations
tests/        Vitest tests
docs/         Design docs and decisions
```

## Documentation

- [Authentication flow](docs/auth-flow.md)
- [Architecture decisions](docs/decisions.md)
- [Products and lookups](docs/product-table.md)
- [API keys](docs/api-keys.md)
