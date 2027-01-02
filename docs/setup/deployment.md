# Deployment

ShelfWatch runs on Vercel with a PostgreSQL database. A cron on a separate server triggers the daily pull text, because Vercel runs code only when a request comes in.

## Environment variables

Set these in Vercel for production. The README lists every variable.

- **Required:** `DATABASE_URL` (on Neon, the pooled URL, whose host has `-pooler`), `APP_URL`, `RESEND_API_KEY`, `EMAIL_FROM`.
- **For the daily text:** the Twilio variables and `CRON_SECRET`. See [sms.md](sms.md).
- **Optional:** `OPENFDA_API_KEY` and `USDA_FDC_API_KEY`. See [api-keys.md](api-keys.md).

`APP_URL` is the address people end up on, `https://shelfwatch.app`. Every other address, `www` included, redirects there. Join links, QR codes, password reset emails and texts all use it, so changing it doesn't update QR codes that are already printed.

Env vars are read when the app starts, so redeploy after changing one.

## Deploying a change

1. Run `npm test` with `TEST_DATABASE_URL` set, `npm run lint` and `npm run build`.
2. If the change has a migration, apply it to production before deploying the code that needs it. Only Ranok runs production migrations:

   ```bash
   npx prisma migrate status
   npx prisma migrate deploy
   ```

   Both print the database they use. Check that it's the right one. They use `DIRECT_URL` when it's set, otherwise `DATABASE_URL`. Set `DIRECT_URL` to the direct URL (on Neon, the host without `-pooler`) when `DATABASE_URL` goes through a connection pooler. The command warns when it's about to use Neon's pooled URL.
3. Merge to `main` and deploy.

The build runs `prisma generate` but never applies migrations. Migrations only add things (see `AGENTS.md`), so the old code keeps working while the new code goes out.

## After deploying

- Open `/` and sign in.
- Scan a product on a real phone. The camera needs HTTPS.
- If texts or the cron changed, run the cron's `curl` by hand ([sms.md](sms.md), "The trigger"). It should print counts.
- Look for startup warnings in the Vercel logs. The app logs one for a missing `APP_URL`, Twilio setup, `CRON_SECRET` or `USDA_FDC_API_KEY`.

## When a page or form is slow

Search the Vercel logs for these. They name the step, never personal data.

- `[db] no connection after … ms (total, idle, waiting)`: couldn't connect to the database. With `total 10` and a high `waiting`, every connection was busy.
- `[db] query timed out after … ms: SELECT "Session"`: the database stopped answering. Right after a quiet period, this points to a connection that died while the instance was paused.
- `… was slow`: a database, Twilio or Resend step took over a second.
- `[request] GET /manage/settings (render) failed`: the page that failed, as a route pattern.

## Good to know

- The Vercel project needs Node.js 22 or newer (`@vercel/functions`).
- Pages and their actions stop after 60 seconds (`maxDuration` in `app/layout.tsx`), the cron route after 300.
- Rate limits trust the first `x-forwarded-for` entry. That's safe on Vercel, which overwrites the header. Putting another proxy in front changes that.
- Security headers are set in `next.config.ts`. HSTS is sent only in production.
