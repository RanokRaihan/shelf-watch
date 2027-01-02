# SMS consent

Nobody gets the daily pull text unless they turn it on themselves, next to the consent wording, and prove the number is theirs with a texted code. Setup, cost and the cron are in `docs/setup/sms.md`.

## What the user sees

Only managers and moderators can get the text. The switch is on Manage > Settings (`/manage/settings`), which asks for their password if they haven't entered it recently. It's off by default.

### Turning it on

1. They open Settings and see "Your daily pull text": a switch, the consent wording and their phone number. If the account has no number, they add one there first.
2. The wording is always visible next to the switch, with links to the Privacy Policy and Terms right under it:

   > Text me a daily pull reminder from ShelfWatch. Up to 1 message a day. Message and data rates may apply. Reply STOP to stop, HELP for help.

3. They turn on the switch and get this text. If their email isn't verified yet, the switch is disabled and the card asks them to verify it first:

   > ShelfWatch: your code is 123456. It expires in 10 minutes. Do not share it with anyone.

4. They enter the code and tap "Verify and turn on". Texts are now on. Until then the switch stays off.

If they already verified that number, there's no code and no email check: the switch turns on right away.

### The daily text

It comes at the time their manager picked, at most once a day, and only when something is still to be pulled that day. Overdue items are added to it but never send a text on their own. For example:

> ShelfWatch: Good morning, Ranok! Your store Main St has 3 items to pull today: Milk, Yogurt, Eggs. 1 overdue. https://YOUR_APP_URL/pulls

Their first daily text also ends with "Reply STOP to opt out."

### Stopping

- **Switch:** they turn it off in Settings. Turning it back on needs no code while the number is the same.
- **STOP:** they reply STOP to any text. To get texts again, they text START to our number.
- **Manager:** a manager can turn off someone's texts but never turn them on. The person can turn their own back on.
- **New number:** changing the number turns texts off until they turn them on again and verify the new one.
- **Role:** texts go off if they become an associate or are removed from the store.

### When a code doesn't work

- **Wrong code:** they see how many tries are left. After 5 wrong tries they need a new code.
- **Expired code:** they're asked to send a new one.
- **Replied STOP before:** they're told to text START to our number, then try again.
- **Too many codes, monthly limit reached or a failed send:** they see a message saying so.

In every case texts stay off.

## How it works in the app

### Turning it on

1. `turnOnPullTextsAction` takes the user from the session, never from the request, so nobody can turn on someone else's texts. It needs the `pullTexts.receive` permission.
2. If `User.verifiedPhone` equals `User.phone`, it skips to step 5.
3. Otherwise it checks that their email is verified and the code limits, holds a place under the monthly text limit, saves a hash of the code in `PhoneVerification` and sends the text.
4. `confirmPhoneCode` counts the try before comparing the code, so parallel guesses can't get past 5.
5. In one transaction it checks that the person is still an active manager or moderator with the same number, sets `pullTexts` and `verifiedPhone`, and saves the consent.

### The consent record

Each turn-on adds a `PullTextConsent` row: who, when, the phone number and the exact wording. The app never edits these rows, and turning texts off doesn't remove them.

The switch and the record both use `PULL_TEXT_CONSENT` in `lib/sms/pull-text-consent.ts`. Changing it affects new turn-ons only; older rows keep the wording that person agreed to.

### Who gets the daily text

The cron route checks this on every send with `gettingPullTexts()`. All of these must be true:

- active in that store
- a manager or moderator
- switch on
- the number on the account is the verified one

### STOP, START and HELP

Twilio handles these replies; they never reach the app. After a STOP, Twilio refuses our next text (error 21610). The app then records it as opted out and Settings shows it. The switch stays on, so after START the next text goes through.

### Limits

- **Codes:** one a minute, 5 an hour and 10 a day, per person and per number, 10 a day per IP, and 50 a day for the whole app.
- **Code life:** 10 minutes, 5 tries. A new code replaces the old one.
- **Number changes:** 10 an hour per person.
- **All texts:** 500 Twilio segments a month for the whole app, codes included. Codes can use at most 150 of them.

## Where the code is

- `components/manage/own-pull-text-card.tsx`: the switch, wording, code and number forms
- `actions/pull-texts.action.ts`: the server actions and their permission checks
- `lib/sms/pull-text-opt-in.ts`: codes, consent, turning on and off, changing the number
- `lib/sms/pull-texts.ts`: the daily send and what managers can change
- `lib/sms/text-log.ts`: the monthly limit and the log of every text
- `content/privacy.md`, `content/terms.md`: what we tell users. Update them if this flow changes.
