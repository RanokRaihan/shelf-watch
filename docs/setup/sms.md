# Daily pull text (Twilio)

A manager picks a send time on `/manage/settings`. Managers and moderators turn on their own text there, after proving their number with a texted code; a manager can only turn other people's off. On days with something still to pull that day, each person who's on gets one text with a greeting, the count, up to 3 item names, how many are overdue and a link to `/pulls`. Overdue items alone don't send a text. The code is in `lib/sms/`; why it's built this way is in `docs/decisions.md` (Texts). How people agree to texts, step by step, is in `docs/sms-consent.md`.

## Setup

Done for production. To set it up again, for example with a new number:

1. Upgrade the Twilio account from trial. A trial texts only verified numbers and adds a trial note.
2. Turn off auto-recharge and add a usage alert, as a backstop to the app's own cap.
3. Buy a toll-free number and submit its toll-free verification. It can't send until that's approved. Describe the opt-in as in `docs/sms-consent.md` and link `/privacy` and `/terms`.
4. Create an API key (Console > Account > API keys) and generate `CRON_SECRET` with `openssl rand -hex 32`.
5. Add the env vars below to Vercel and redeploy.
6. Add the crontab line on the droplet (see "The trigger").

## Env vars

- `TWILIO_ACCOUNT_SID`: starts with `AC`.
- `TWILIO_API_KEY_SID` + `TWILIO_API_KEY_SECRET` (preferred), or `TWILIO_AUTH_TOKEN`.
- `TWILIO_FROM`: the toll-free number in E.164 (`+18005550100`), or `TWILIO_MESSAGING_SERVICE_SID` (`MG…`), which wins when set. With a Messaging Service, set `TWILIO_FROM` too: it's the number shown to people who need to text START.
- `CRON_SECRET`: the cron sends `Authorization: Bearer <CRON_SECRET>`. Without it the route answers 401 to everyone.
- `APP_URL` must be set in production; the link in the text uses it.

In `npm run dev` without `TWILIO_ACCOUNT_SID`, texts and codes print to the server console instead.

## Turning it on

1. The switch on `/manage/settings` is off by default. The consent wording (`lib/sms/pull-text-consent.ts`) and links to the Privacy Policy and Terms are always visible next to it.
2. Turning it on needs a verified email, then texts a 6-digit code: 10 minutes, 5 tries, stored hashed. Texts start only after the right code. If that number is already verified for that person, no code is sent.
3. Each turn-on saves the time, wording and number in `PullTextConsent`.
4. Changing the number turns texts off until the new one is verified.

Codes are limited to one a minute, 5 an hour and 10 a day, per person and per number, 10 a day per IP, and 50 a day for the whole app (`RATE_LIMITS` in `lib/core/rate-limit.ts`).

## The trigger (droplet crontab)

Vercel runs code only when a request comes in, so something has to call the app every 15 minutes. The droplet's built-in cron does it; nothing is installed or deployed there.

1. SSH into the droplet and run `crontab -e`.
2. Add this line with the real secret, and save. Use `https://shelfwatch.app`, without `www`: other addresses redirect there, and this `curl` doesn't follow redirects or report them, so it would silently send nothing:

```
*/15 * * * * curl -fsS -m 60 -H "Authorization: Bearer YOUR_CRON_SECRET" https://shelfwatch.app/api/cron/pull-texts > /dev/null
```

Each call checks every store whose send time has come and texts whoever hasn't been texted that day. A text that's more than 3 hours late (cron or droplet down) is skipped for the day. Running it twice can't send twice. To stop all texts, delete the line. To test by hand, run the `curl` without `> /dev/null`: it prints counts like `{"stores":1,"sent":2,...}`.

Vercel Cron would also work with the same secret (it sends the same header), but per-store times need the Pro plan.

## Limits and cost

- `MONTHLY_SEGMENT_LIMIT` (500) in `lib/sms/sms-config.ts`, for the whole app, counted in Twilio segments per UTC calendar month, codes included. Codes can use at most 150 of them (`MONTHLY_CODE_SEGMENT_LIMIT`), so daily texts always have at least 350; past that, only codes stop until the 1st. When all 500 are used up, texts are skipped (logged as Skipped) and no codes go out until the 1st, and managers see a paused notice on Settings.
- Texts are built to fit one 160-character segment (plain GSM characters only), so one text is one segment.
- Rough cost: a toll-free number is a couple of dollars a month, and each text is around a cent with carrier fees. Check Twilio's pricing page for current numbers.

## STOP replies

Twilio handles STOP and START itself. Texting someone who replied STOP fails with error 21610; the app records it as Opted out and Settings shows "Replied STOP". A code to that number fails the same way, and the person is told to text START to our number and try again. Nothing changes on our side when they reply START: the next text just goes through.
