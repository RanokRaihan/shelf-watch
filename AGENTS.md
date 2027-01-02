<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# ShelfWatch: agent notes

Barcode-scan tool for retail teams to track product pull dates. This file holds only what the code doesn't tell you. Read the code for what each file does.

## Keeping this file lean

- Before starting a task, ask me any questions you need to fully understand what I want.

- After finishing a task, list every changed file grouped by review priority. High, Medium and Skip.
- Update this file only when a command, rule, the folder layout, or a gotcha changes. Don't list files or describe what a component renders; that's what the code is for.
- Record architecture decisions in `docs/decisions.md`. When one changes, edit or replace its entry instead of appending, so it only says what's true now.
- Aim to keep this file around 150 lines. If a section grows, move the detail to `docs/` and link it.
- Don't use Markdown tables here; formatters pad them to huge widths.

## Commands

- `npm run dev` (dev server), `npm run dev:https` (self-signed HTTPS, for the camera on LAN phones), `npm run build`, `npm run lint`, `npm test` (Vitest).
- `npm test` never uses `DATABASE_URL`. DB tests run only with `TEST_DATABASE_URL` (a disposable, migrated database) and are skipped otherwise.
- `npm run products:relookup`: one-off re-check of every NOT_FOUND and FAILED product (see `docs/product-table.md`). Resumable with the command it prints.
- `npm install` runs `prisma generate` and copies the scanner's `zxing_reader.wasm` into `public/` (`postinstall`, gitignored). The Prisma CLI config is `prisma7.config.ts` (schema and migrations paths, `DATABASE_URL` via dotenv).
- Don't run migrations. Ranok runs them, or approves a one-time exception.

## Stack

- Next.js 16 (App Router, TypeScript, Tailwind) with `cacheComponents` and `partialPrefetching` on. One app, no separate backend.
- Prisma 7.10.1 (pinned) with the `@prisma/adapter-pg` driver adapter, on Postgres. The generated client is in `app/generated/prisma/` (gitignored).
- shadcn/ui, style `base-nova`, built on `@base-ui/react`, not Radix. Toasts with `sonner`, forms with `@tanstack/react-form` + `zod`, hashing with `bcryptjs`, QR with `qrcode`, themes with `next-themes`.
- `.env`: `DATABASE_URL`, and optional `APP_URL` (public origin for join and password reset links; required in production), `OPENFDA_API_KEY`, `USDA_FDC_API_KEY` (product lookups), `RESEND_API_KEY` and `EMAIL_FROM` (account emails; required in production), the Twilio vars and `CRON_SECRET` (daily pull text, see `docs/setup/sms.md`) and `TEST_DATABASE_URL`. See `.env.example`.

## Docs

- `docs/auth-flow.md`: Ranok's auth design (PIN, password, devices, sessions, manager access, user flows). Read it before touching auth. If the code and the doc disagree, ask.
- `docs/decisions.md`: current architecture decisions and why.
- `docs/product-table.md`: the Product / StoreProduct split, the provider chain and caps, and who may write `Product`. Read it before touching products or lookups.
- `docs/setup/deployment.md`: Vercel, env vars, migrations and what to check after a deploy.
- `docs/setup/api-keys.md`: how to get and add the optional lookup API keys.
- `docs/setup/sms.md`: the daily pull text: Twilio setup, the monthly cap and the droplet cron that triggers it.
- `docs/sms-consent.md`: how people agree to texts, step by step, and what we record.
- `docs/audit/`: dated security and bug audits. Each finding has a status; some are still open.
- `node_modules/next/dist/docs/`: the Next.js guides for this version.

## Scope

- Core loop (scan, set pull date, today's list) plus auth as described in `docs/auth-flow.md`.
- The daily pull text (`docs/setup/sms.md`) is the one approved notification. No others until Ranok says so. Account emails (like the verification code) aren't notifications. Stats live only on the manager Overview (`/manage`); no tracking or third-party analytics.
- The database is live in production with real data. Change `prisma/schema.prisma` only when Ranok asks for it in the task. Keep changes additive (nullable or defaulted columns, new tables); never drop, rename or change a type without an approved plan. Commit the migration SQL with the change, and apply it before deploying the code that needs it.

## Folder layout

- `app/`: routes only. `(auth)/` holds guest and entry pages (`/register`, `/sign-in`, `/join/[token]`, `/unlock`, `/pending`, `/forgot-password`, `/reset-password/[token]`); `(legal)/` holds `/terms` and `/privacy`; `(app)/` holds signed-in pages (`/pulls`, `/scan`, `/products/[gtin]/suggest`, `/role-setup`, `/manage/*`). `app/api/cron/` holds route handlers called by the cron, guarded by `CRON_SECRET`. The pull list tabs (`/pulls`, `/pulls/previous`, `/pulls/upcoming`) share `(app)/pulls/layout.tsx`. Manager pages with the tab bar are in `(app)/manage/(tabs)/`; `/manage/login` sits outside it. The product list and requests share `(tabs)/products/(list)/layout.tsx`; the edit page `products/[gtin]` sits outside it.
- `content/`: the Terms and Privacy text, in Markdown. Keep it true when what we collect, store or share changes, and update its date.
- `actions/`: server actions, one `"use server"` file per feature, named `<feature>.action.ts`. Never inside `app/`.
- `components/<feature>/` (`auth/`, `pulls/`, `scan/`, `products/`, `manage/`, `legal/`, `landing/`): page sections, guards and skeletons. `components/layout/`: shared app chrome. `components/form/`: form fields shared across features. `components/ui/`: shadcn components.
- `scripts/`: one-off Node scripts, run with `tsx` under the `react-server` condition (see `package.json`). `tests/<feature>/`: Vitest tests, `*.test.ts`.
- `lib/`: all database and business logic, as plain functions.
  - `db.ts` (the single Prisma client; don't create another) and `utils.ts` (shadcn `cn`) stay at the root.
  - `core/`: action plumbing and app-wide server helpers (`action-result`, `safe-action`, `errors`, `app-url`, `db-pool`, `log`).
  - `auth/`: auth, sessions, devices and secrets. `store/`: store management (members, invites, QR). `format/`: pure display and text helpers, safe on client and server. `barcode/`: GTIN parsing (pure). `products/`: products, re-lookup, and the third-party provider chain (`lookup/`, limits in `lookup-config.ts`). `pulls/`: pull items and date math (`pull-dates.ts` is pure). `overview/`: manager Overview stats. `email/`: sending email (Resend). `sms/`: the daily pull text (Twilio, the monthly cap, send times). `validations/`: Zod schemas, named `<feature>.validation.ts`.
  - A new feature gets its own folder (for example `lib/pulls/pull-items.ts`).
  - Import with the full path (`@/lib/auth/session`). No barrel `index.ts` files.

## Rules

- Server actions and route handlers only call `lib/` functions. No Prisma calls in components or actions.
- File names: kebab-case base name plus a dot role suffix (`store-invite.action.ts`). Don't use `_` (a leading `_` marks a private folder in `app/`).
- Keep `page.tsx` and `layout.tsx` thin: metadata, the page shell, `Suspense` boundaries, and composing components. A section's skeleton is exported from the same file as the section.
- Use shadcn components and theme tokens (`bg-background`, `bg-muted`, `bg-primary`, `text-muted-foreground`, …). No hardcoded colors, and `primary` is the only accent. Exception: the QR code, product barcodes and their printed text are fixed black on white so they stay scannable, and the camera frame, scrim and spinner over live video are fixed black/white. Emails (`lib/email/`) use hex copies of the light theme, since mail apps can't read tokens.
- `components/ui/` has only `button`, `input`, `label`, `card`, `separator`, `field`, `select`, `sonner`, `dropdown-menu`, `alert-dialog`, `dialog`, `popover`, `calendar`, `collapsible`, `checkbox`, `toggle`, `toggle-group`, `switch`. Add more only when asked.
- `button` and `input` keep shadcn's stock sizes (button `h-8`, `sm` `h-7`, `lg` `h-9`; input `h-8`). Set phone-first touch sizes where they're used with `className` (`h-12 text-base`).
- Don't change theme colors or radius in `app/globals.css`; Ranok sets those.
- In `lib/`, log errors with `logError()` (`lib/core/log.ts`), never `console.error(error)`: raw errors can hold phone numbers, emails and codes.
- In forms, call server actions through `callAction()` (`lib/core/call-action.ts`). TanStack Form hides a thrown error, so a dropped connection would show nothing.
- Comments: only when the code isn't clear on its own, one short line. No multi-line or block comments.
- Every server action is built with `createAction` (`lib/core/safe-action.ts`) and returns an `ActionResult`. `lib/` functions throw `AppError` for expected errors.
- Usernames and emails are stored lowercase. Reuse `usernameSchema` and `phoneSchema` (US only, normalized to E.164) wherever a username or phone is entered, and lowercase emails before lookup.
- Every auth form has `method="post"`, so a submit before hydration never puts a PIN or password in the URL.
- Commits and pull requests are Ranok's only. Never add Claude or any AI tool as author or co-author: no `Co-Authored-By`, session links or "Generated with" lines.

## Page protection

Every page calls its own guard from `lib/auth/session.ts` in a `Suspense` child that wraps its content, never in a layout.

- Private pages (`/pulls`, `/scan`, `/products/*`): `requireSession()`. No session goes to `/unlock`.
- Who may do what is in `lib/auth/permissions.ts` (the table in `docs/auth-flow.md` 1.1). Ask for a permission with `can()` or `requirePermission()`; don't compare roles.
- Manage pages (`/manage/*`): `requirePermission("<permission>")`. People who can't open the manage area (associates, or no password) go to `/pulls`; without this permission, to `/manage`; without recent password access, to `/manage/login`. Pass `{ next }` to come back to the page after the password.
- `/manage/login`: `requireManagerLogin()`. Someone who already has access goes to `/manage`.
- `/role-setup`: `requireRoleSetup()`. Only someone whose new role waits for a password; others go to `/pulls`.
- Guest-only pages (`/register`, `/sign-in`, `/join/[token]`): `requireGuest()`. A session goes to `/pulls`, a trusted device to `/unlock`, a pending one to `/pending`.
- Password reset pages (`/forgot-password`, `/reset-password/[token]`): `allowAnyone()`. Open to guests and signed-in people; redirects nobody.
- Legal pages (`/terms`, `/privacy`): no guard. They're static and open to everyone.
- Entry pages: `/` (`getEntryRoute()`), `/unlock` and `/pending`. They never send anyone to `/`, so a revoked device can't loop.
- Mutations check too, since actions can be called without the page: guest-only ones call `assertGuest()`, private ones `getSession()` / `requireSession()`, manage ones `requirePermission()`. `requireManagerSession()` skips the recent password; use it only for what a PIN alone may do (sending and checking the email code).
- Hiding a link (like "Manage store" in the user menu) is cosmetic. The page guard is what protects it.

## Gotchas

### Next.js

- With `cacheComponents`, anything that reads cookies, the time, or `usePathname` must sit inside `Suspense`. A function that reads the time without cookies may need `await connection()` first (see `getJoinStore()`), or a cookie-less prerender runs it at build time.
- A `redirect()` inside a streamed `Suspense` boundary arrives as a client-side redirect, and the page goes blank until the next one loads. To keep something on screen, use `router.replace()` in a client component (like `EntryRedirect`).
- A `redirect()` in a server action drops the action's result. When the client should toast on success, return the result and navigate on the client with `router.replace()`.
- `createAction` calls `unstable_rethrow` first so `redirect()` and `notFound()` still work inside actions. Keep it that way.
- Route params are passed down unawaited and awaited inside the `Suspense` boundary.
- LAN testing needs `allowedDevOrigins: ["192.168.*.*"]` in `next.config.ts`. Without it the page never hydrates and forms fall back to a native GET. Restart `next dev` after changing it.

### Prisma

- `lib/db.ts` caches the client on `globalThis`. Restart the dev server after a schema change.
- `pg` has no time limits by default. The only pool is `createDbPool()` (`lib/core/db-pool.ts`), which adds them; never create another. Inside `$transaction`, use only `tx` and never call an outside API.
- With the pg adapter, a P2002 reports only the index name (`meta.driverAdapterError.cause.constraint.index`, like `User_username_key`). `lib/core/errors.ts` parses it into a field. Postgres reports one violation at a time.
- `$queryRaw` throws on a `void` result (like `pg_advisory_xact_lock`). Use `$executeRaw` for those.
- `prisma migrate dev` refuses to run non-interactively. When a migration is approved, generate the SQL with `prisma migrate diff` and apply it with `prisma migrate deploy`.
- The npm `latest` tag for the `prisma` CLI may point at an 8.x release candidate. Keep CLI and client both on 7.10.1.

### Zod and forms

- Don't add `abort: true` to field checks in a refined schema (like `registerSchema`): an aborted issue makes Zod skip the `refine`.
- Mismatch checks (Confirm password, Confirm PIN) use a `refine` with `when`, plus a field `onBlur` validator with `onBlurListenTo`.

### Auth

- `getClientIp()` trusts the first `x-forwarded-for` entry. Behind a proxy that appends to the header instead of overwriting it, a client can fake its IP and dodge the rate limits.
- Only sha256 hashes of device and session tokens are stored; `Session.id` is the hash, so never send session ids to the client. Join link tokens are the exception: stored plain, since they're printed on the wall.
- Change `User.role` only through `lib/store/roles.ts`. It keeps the last manager, logs the change and clears what no longer fits the role.
- Links in emails use `emailLinkOrigin()`, never `appOrigin()`, which can fall back to a faked Host header.
- Auth cookies set `secure` only in production, so phones can test over LAN http.
- The read helpers in `lib/auth/session.ts` never set cookies, so they work in Server Components. `setAuthCookies()`, `setDeviceCookie()` and `endSession()` work only in server actions and route handlers.
- Expired or idle sessions are deleted only on their next request. Anything that lists sessions must filter by the same rules as `getSession()`.
- PIN lockout: `failedPinAttempts` keeps counting across locks and resets only on a correct PIN; `failedPinAttempts / 5` picks the step (1, 5, 15 min). The store QR login counts in `RateLimit` (`REJOIN_FAILURES`) instead; don't touch the User lock for its misses.
- Count a PIN or password try before comparing it (`claimTry()` in `lib/core/rate-limit.ts`, `claimPinTry()` in `lib/auth/lockout.ts`), never after: the hash takes about 250 ms, and parallel guesses would all pass.
- Password lockout is split: `/sign-in` counts misses per user and IP in `RateLimit` (`SIGN_IN_FAILURES`) and no longer uses the User lock fields; `/manage/login` counts on the Session, and the 5th miss ends the session. Don't touch the User lock fields from `/manage/login`. It also has a per-user rolling cap in `RateLimit` (20 misses in 24 hours) that a new session doesn't reset.

### Texts

- Only the person can turn on their own texts (`lib/sms/pull-text-opt-in.ts`); never set `User.pullTexts` to true anywhere else.
- A number is verified only while `User.verifiedPhone` equals `User.phone`. Pick recipients with `gettingPullTexts()`.
- Send texts through `reserveText()` and `sendReservedText()` (`lib/sms/text-log.ts`), so they count toward the monthly limit.
- Keep texts to one 160-character GSM-7 segment: run text through `toGsm()` (`lib/sms/pull-text-message.ts`). One emoji or curly quote switches the whole text to UCS-2 (70 characters a segment).
- `MONTHLY_SEGMENT_LIMIT` counts Twilio segments, not texts, across all stores. Only SENT and PENDING rows count. Codes also have their own share of it (`MONTHLY_CODE_SEGMENT_LIMIT`).
- `TextMessage` is unique per person and store day (`day` is null for codes): insert the row before sending, so two cron runs can't text twice.

### Phones and browsers

- iOS ignores `inputMode` on password fields, so `PinInput` uses `type="text"` with `-webkit-text-security`. The browser's reveal of the last digit can't be timed, so `PinInput` hides the native text and draws its own digit and dots.
- iOS Safari doesn't open the keyboard on a programmatic focus without a tap.
- To keep focus during a pending submit, make the input `readOnly`, not `disabled`.
- The Clipboard API isn't available on LAN http; fall back to `execCommand("copy")`.
- The camera (`getUserMedia`) needs HTTPS or localhost. Test `/scan` on phones with `npm run dev:https` (accept the cert warning once).

### UI

- Dark mode uses the `.dark` class (`&:is(.dark *)`). Leave `disableTransitionOnChange` off the `ThemeProvider`; it cancels the mode toggle's icon animation.
- Row links use a stretched link (`ROW_CLASS` / `ROW_LINK_CLASS` in `components/manage/member-row.tsx`). Any button inside the row needs `relative z-10`.
- `app/(app)/layout.tsx` doesn't render `main`. Pages and nested layouts wrap content in `AppMain`, and any bar that must line up with the logo uses `APP_CONTAINER`.
- Printing: hide non-printable chrome with `print:hidden`, and use `print:text-black` so dark mode doesn't print light text.
