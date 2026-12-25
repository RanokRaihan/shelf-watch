# Test report, December 24, 2026

The app works end to end after one serious bug was fixed: **no text message could be sent at all**. Four smaller problems were fixed afterwards. Nothing here touched the dev or production database.

## Results

- **Automated tests:** 314 of 315 pass, with every database test running for the first time. The one failure was a mistake in the test, corrected since (see below).
- **Type-check and lint:** pass.
- **In the browser:** every feature below was used in a real (headless) Chrome at phone width, with a separate browser for each person. All of them worked, apart from the smaller problems below.

## Fixed

**Every text failed to send (serious).** Verification codes and daily texts both stopped with a database error before reaching Twilio. The line that locks the monthly count used `$queryRaw`, which can't read an empty (`void`) result. It's now `$executeRaw`, in `lib/sms/text-log.ts`. The bug was already in the first version of the daily text (commit `4c46337`). The database tests catch it, but they had always been skipped.

## Smaller problems, fixed after the test run

1. **The Settings tab was hard to find on phones.** At 390 px wide only "Se" showed. The manage tabs are now smaller and closer together on phones, so all four fit from 360 px up. On narrower phones, or with counts on the tabs, the bar still scrolls, and it now moves to the open tab. Code: `components/layout/tab-links.tsx`.
2. **Tapping the chosen date again cleared it.** It now stays. Code: `components/scan/date-picker-field.tsx`.
3. **An empty pull date showed three errors at once.** It now shows only "Pick a pull date". Code: `lib/validations/scan.validation.ts`.
4. **One email verification test was wrong.** It expected no wait when switching back to an address that got a code seconds ago. The app makes them wait 60 seconds, as `docs/auth-flow.md` 4.13 says, and the test now expects that. It needs a database, so the corrected test hasn't been run yet.

The first three were checked again in a browser.

## What was tested in the browser

### Accounts and sign-in

- Landing page, Terms and Privacy open signed out; private pages send guests to `/unlock`
- Create a store, with mismatched password and PIN refused
- Verify email: wrong code, right code, change the address
- Sign in on a new browser, by email, with a wrong password refused
- Unlock with a PIN; 5 wrong PINs lock it for 1 minute
- A session idle for 31 minutes ends
- Manager password: wrong password refused, Lock works, 5 wrong tries end the session
- Forgot password: same answer for unknown accounts, the link works once, old sessions end
- Forgot PIN: approved with the code from the phone, wrong code refused, request from a new phone rejected, manager resets with a password
- New phone with QR and PIN; the old phone is logged out

### People and roles

- Join by link: missing fields and a taken username refused, then waiting for approval
- Approve and reject people
- New join link: the old one stops working
- Promote to moderator, with password setup; demote again; role history
- The only manager can't step down
- Sign out and revoke someone's phone; remove a person, who is locked out right away
- Associates can't open any manage page; moderators can't open Invite or the store's text settings
- A second store can't see the first store's people or products

### Scanning and pull dates

- Camera reads an EAN-13 barcode from a test video; a blocked camera shows help
- Typed barcode: letters and wrong check digits refused
- Product found online and saved; name changed by hand
- Today can't be picked in either calendar
- "1 week before" that lands too early becomes tomorrow, with a note
- Missing pull date, pull date after expiry and exact duplicates refused
- "Already tracked" screen and saved shelf location

### Pull lists

- Previous, Today and Upcoming show the right items and counts
- Pulled (0 refused), Skip and Delete, each with Undo
- Undo is refused when it would create a duplicate
- Upcoming items can't be marked pulled

### Products and Overview

- Suggest a fix, approve it, dismiss it
- Product list, search and edit
- Overview numbers and the 30-day view

### Daily pull text

- Consent wording and links show before any code is sent; the switch stays off until the right code
- Wrong code shows the tries left; asking again within a minute is refused
- Each turn-on saves a consent record; turning back on needs no new code
- Changing the number turns texts off and asks for a new code; a taken number is refused
- A manager can turn someone off but not on; demoting turns texts off
- The cron refuses a missing or wrong secret
- Only overdue items: nothing sent
- Items due today: one text each, even with two cron calls at the same moment and a third after

The text it sent:

> ShelfWatch: Good evening, Morgan! Your store Main St Market has 2 items to pull today. 1 overdue. http://localhost:3977/pulls Reply STOP to opt out.

### Other

- Light and dark mode, and the "not found" page

## Not tested

- Real texts and emails. Twilio and Resend were off, so messages were printed instead. STOP replies, failed sends and the monthly limit were tested only with a stand-in for Twilio.
- Real phones, Safari and iOS, including code autofill and the phone camera
- Printing the QR code
- Cancelling a promotion that's waiting
- The live site, its data and the droplet cron

## How it was run

A temporary Postgres 17 on this Mac held only made-up data. All 8 migrations applied cleanly and matched the schema. The app ran with `next dev`. The database was deleted afterwards.

To run the database tests again, set `TEST_DATABASE_URL` to an empty, migrated database and run `npm test`.
