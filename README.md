# ShelfWatch

ShelfWatch helps retail teams pull products before they expire. Staff scan a barcode, set a pull date, and see what needs to come off the shelf today.

Live at [shelfwatch.app](https://shelfwatch.app).

## Features

- **Barcode scanning:** phone camera or typed number, with product details looked up from Open Food Facts, openFDA, USDA FoodData Central and UPCitemdb.
- **Pull dates:** pick a date, or count back from the expiry date. Save the aisle, section and shelf too.
- **Pull lists:** overdue, today and upcoming items. Mark items pulled (with quantity) or skipped, or delete them, all with undo.
- **Daily pull text:** managers and moderators can opt in to one text on days with something to pull, at a time the store's manager picks.
- **Manager overview:** team activity, on-time rate, units pulled and upcoming workload.
- **Products:** each store has its own names, item numbers, locations and lead days. Anyone can suggest a fix; managers and moderators approve or dismiss it.
- **Team access:** staff join with a printable QR code, and a manager or moderator approves them. Managers can change roles, remove people and revoke lost phones.
- **Sign-in:** everyone unlocks their own phone with a PIN. The manage pages also need a password. Forgotten PINs and passwords can both be reset.

### Roles

- **Associate:** scans products, handles pulls and suggests product fixes.
- **Moderator:** also approves people and PIN resets, edits products and sees the overview.
- **Manager:** also changes roles, removes people, and manages devices, the join link and store settings.

The full permission table is in [docs/auth-flow.md](docs/auth-flow.md).

## Tech stack

- Next.js 16 (App Router), React 19, TypeScript
- PostgreSQL with Prisma 7
- Tailwind CSS 4, shadcn/ui
- TanStack Form, Zod
- Resend (email), Twilio (texts)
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

- **Emails and texts:** without Resend and Twilio keys, `npm run dev` prints them to the server console, verification codes included.
- **Scanning from a phone:** the camera needs HTTPS or localhost. Run `npm run dev:https`, open your computer's network address on the phone, and accept the certificate warning once.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `DIRECT_URL` | No | Direct connection for the Prisma CLI, when `DATABASE_URL` uses a pooler |
| `APP_URL` | In production | Public address used in join links, QR codes, emails and texts |
| `RESEND_API_KEY` | In production | Sends account emails through Resend |
| `EMAIL_FROM` | In production | Sender address, on a domain verified in Resend |
| `TWILIO_ACCOUNT_SID` | For texts | Twilio account |
| `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | For texts | Twilio API key (preferred) |
| `TWILIO_AUTH_TOKEN` | No | Used instead of the API key |
| `TWILIO_FROM` | For texts | The number texts come from |
| `TWILIO_MESSAGING_SERVICE_SID` | No | Sends through a Messaging Service instead of `TWILIO_FROM` |
| `CRON_SECRET` | For texts | Protects the route that sends the daily text |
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
| `npm test` | Run the tests |
| `npm run products:relookup` | Retry product lookups that failed or found nothing |

## Testing

`npm test` never uses `DATABASE_URL`. Without `TEST_DATABASE_URL`, the database tests are skipped, and those cover sign-in limits, password and PIN resets, roles and texts. To run everything, create an empty database, apply the migrations to it, and point the tests at it:

```bash
createdb shelfwatch_test
DIRECT_URL="postgresql://localhost:5432/shelfwatch_test" npx prisma migrate deploy
TEST_DATABASE_URL="postgresql://localhost:5432/shelfwatch_test" npm test
```

The tests create and delete data, so never point them at a real database.

## Deployment

The app runs on Vercel. Migrations are applied by hand before a deploy that needs them, and a cron job calls the app every 15 minutes to send the daily text. See [docs/setup/deployment.md](docs/setup/deployment.md).

## Project structure

```
app/          Routes and layouts
actions/      Server actions, which only call lib/
components/   UI, grouped by feature
lib/          Database and business logic
content/      Terms and Privacy text
prisma/       Schema and migrations
scripts/      One-off maintenance scripts
tests/        Vitest tests
docs/         Design docs, decisions, setup guides and audits
```

## Documentation

- [Authentication flow](docs/auth-flow.md): PINs, passwords, devices, sessions and permissions
- [Architecture decisions](docs/decisions.md): what was chosen and why, and what isn't built yet
- [Products and lookups](docs/product-table.md): the product tables and the lookup providers
- [SMS consent](docs/sms-consent.md): how people agree to texts
- Setup: [deployment](docs/setup/deployment.md), [texts](docs/setup/sms.md), [product lookup keys](docs/setup/api-keys.md)
- Audits: [2026-12-31](docs/audit/2026-12-31.md), [2026-11-17](docs/audit/2026-11-17.md)
- [AGENTS.md](AGENTS.md): conventions and gotchas for working in this code
