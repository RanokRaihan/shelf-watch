# Shelf Watch: Authentication Flow

This file describes how sign in, sessions and permissions are meant to work in Shelf Watch.
Read it before writing or changing anything related to auth, sessions, devices, invites or roles.
If code and this file disagree, ask before changing either one.

---

## 1. The basic idea

Shelf Watch works like a store register, but on each colleague's own phone.

- **PIN** is for everyday work: scanning products, setting pull dates, marking items pulled.
- **Password** is for work in the manage area: approving people, editing products and, for managers, removing people, invite links and store settings.

There are **no shared store devices**. Every colleague uses their own personal phone. Every device belongs to exactly one user.

A PIN never works on its own. It only works on a phone that has already been trusted for that user (see Device token below). This is what makes a short PIN safe enough: someone on the internet cannot just type a username and guess PINs. The one exception is logging in on a new phone through the store QR (4.7), which needs the join link and allows only a few wrong PINs a day (section 5).

The password is not a separate login. Managers and moderators unlock with their PIN like everyone else. When they open a page in the manage area, the app asks for their password and gives them manager access for a short time on top of their PIN session. A PIN alone never opens the manage area.

### 1.1 Roles and permissions

This table is the source of truth. The code for it is `lib/auth/permissions.ts`; nothing else should compare roles to decide what someone may do.

| Action | Manager | Moderator | Associate |
|---|---|---|---|
| Scan, add and handle pulls | Yes | Yes | Yes |
| See pull lists | Yes | Yes | Yes |
| Suggest a product edit | Yes | Yes | Yes |
| Manage own account and own devices | Yes | Yes | Yes |
| Open the manage area and see Overview | Yes | Yes | No |
| See the members list and member details | Yes | Yes | No |
| Approve or reject new members | Yes | Yes | No |
| Approve or reject PIN resets | Yes | Yes | No |
| Edit products, approve or reject product edit requests | Yes | Yes | No |
| Change someone's role | Yes | No | No |
| Disable or remove members | Yes | No | No |
| See, sign out or revoke another member's devices | Yes | No | No |
| See, share or rotate the join link | Yes | No | No |
| Turn on or off their own daily pull text | Yes | Yes | No |
| Change store settings (daily pull text time, turn off someone else's texts) | Yes | No | No |

- The server checks every page and action. The UI also hides what someone can't use.
- Everyone can act only on their own store's data.
- New members always join as associates.
- A moderator with no password can't open the manage area, and doesn't see links to it. People get a password before their role starts (4.11), so this shouldn't happen.
- Not built yet: store settings other than the daily pull text, and a page where associates see their own phones or revoke their other ones. Anyone can forget the phone they're holding (4.14).

---

## 2. The three things we track

### Device token (long-lived)
- Answers: "Is this phone trusted, and who does it belong to?"
- Stored in the `Device` table. Only a hash of the token is saved, never the raw token.
- Sent to the browser in an httpOnly cookie named `sw_device`.
- Lasts about 90 days, renewed each time the phone is used (`lastSeenAt` is updated).
- A device only counts if it has `approvedAt` set and `revokedAt` empty.
- The server enforces the 90 days too: a device whose `lastSeenAt` (or `createdAt`, if never used) is older than that counts as revoked, so a copied cookie doesn't outlive the browser's max age.

### Session (short-lived)
- Answers: "Who is using the app right now, and are they still active?"
- Stored in the `Session` table. The row id is the hash of the cookie token.
- Sent to the browser in an httpOnly cookie named `sw_session`.
- Created when the user enters a correct PIN.
- Ends when:
  - the user has been idle for **30 minutes** (`lastActiveAt` is too old), or
  - it reaches the absolute limit of about **10 hours** (`expiresAt`, roughly one shift), or
  - the user locks or logs out, or
  - a manager disables the user or revokes the device, or the user revokes or forgets it (4.14).
- An ended session is deleted from the database, not just marked.

### Manager access (very short-lived)
- Answers: "Has this manager or moderator confirmed their password recently?"
- Stored as `managerUntil` on the `Session` row, not on the User.
- Set to now + **15 minutes** after a correct password.
- Nothing has to happen when it runs out. The next manager check compares the time, fails, and asks for the password again.
- Because it lives on the session, locking or ending the session also ends manager access.

### Why database sessions and not JWT
The database row is the truth. When a manager removes a person or a lost phone, we delete their session rows and they are out on their very next request. A JWT would stay valid until it expires.

---

## 3. How every request is checked

There is one helper (in `lib/auth/session.ts`) that every protected page and every server action uses. Roughly:

1. Read the `sw_session` cookie and hash it.
2. Find the Session row, including its user and device.
3. Reject and send to `/unlock` if any of these is true:
   - no row found
   - `expiresAt` has passed
   - `lastActiveAt` is more than 30 minutes ago (delete the row)
   - the device is revoked or not approved
   - the user status is not ACTIVE
4. If `lastActiveAt` is more than about 1 minute old, update it. (Do not write on every single request.)
5. Return the user, device and session.

A second helper, `requirePermission()`, is for everything in the manage area. It does the above and then checks, in this order:

1. The role may open the manage area and the user has a password. If not, send to `/pulls`.
2. The role has the permission this page or action needs (1.1). If not, send to `/manage`.
3. `managerUntil` is in the future. If not, send to the password screen.

### Important rules
- **Every server action in `/actions` must call the auth helper itself.** Server actions can be called directly, so protecting the page is not enough.
- **The store id always comes from the session**, never from form input or URL params.
- **Role is read from the database on every request**, so a demotion takes effect right away.
- Do not depend on Next.js middleware for the real check. Middleware can at most send people with no cookie to `/unlock`.

### Idle time on the phone
A home screen app coming back from the background often shows the old page without reloading. To handle this, the client listens for the app becoming visible again and refreshes, so the server check runs and an expired session goes straight to `/unlock`.

---

## 4. User flows

### 4.1 Manager creates a store
1. Opens the landing page, taps Register.
2. Enters name, username, phone, email, password, store name and timezone.
3. The store is created. This person becomes the MANAGER and is ACTIVE right away.
4. They set a PIN for everyday work.
5. Their phone becomes a trusted, approved device (`sw_device` is set) and a session starts.
6. We email them a code to verify their address (4.13).

### 4.2 Manager shows the join link / QR
1. Opens Members and taps "Invite" (`/manage/members/invite`). The app asks for the password if needed, which gives manager access. Managers only: moderators don't see Invite.
2. Each store has one active join link. If there is none, opening the page creates it: a `StoreInvite` row with a random token and no expiry. The page shows the QR code for `/join/[token]`, the link with a Copy button, and the store name.
3. The manager can print it (only the QR, store name and how to join) or show it on screen.
4. "Rotate link" asks for confirmation, then revokes the old invite and creates a new one. Old QR codes stop working, printed copies included. Store links never expire on their own; rotating is how one is turned off.

### 4.3 Colleague joins
1. Scans the store QR. It opens the join page in the browser.
2. Enters name, username, phone and PIN (entered twice).
3. A User is created with status **PENDING** and role ASSOCIATE.
4. A Device is created for this phone, tied to the new user, with `approvedAt` empty. `sw_device` is set.
5. The screen says "Waiting for approval."
6. A manager or moderator sees the request and taps Approve (needs manager access). This sets the user to ACTIVE and sets `approvedAt` on the device.
7. Next time the colleague opens the app, they see the PIN screen.

Approval exists because the QR is universal. Without it, anyone with a photo of the QR, or someone who used to work there, could join.

### 4.4 Everyday use
1. Colleague opens the app. The device token is valid, so the PIN screen shows their name already.
2. Enters PIN. The server checks it and creates a session.
3. They scan products and set dates.
4. After 30 minutes idle, the session ends. Next time they only need the PIN again.

### 4.5 Manager action
1. A manager or moderator is using the app normally with their PIN.
2. Opens the manage area, or anything in it.
3. If `managerUntil` is empty or in the past, they see the password screen.
4. Correct password sets `managerUntil` to now + 15 minutes, and they go back to where they were.
5. After 15 minutes they are still signed in, just without manager access.

### 4.6 Forgot PIN
The person chooses their new PIN themselves, so nobody else ever knows it. The old PIN works until the new one takes over. A request (`PinResetRequest`, one per user) lasts 24 hours.

**Colleague on their trusted phone**
1. On `/unlock`, "Forgot your PIN?" asks for a new PIN (entered twice).
2. The phone shows a 4-digit code and waits. They can cancel, or go back and use the old PIN.
3. A manager or moderator sees the request on Members, taps Approve (needs manager access) and types the code from the colleague's phone. The code is never shown to the person approving, so approving means looking at the right phone.
4. The new PIN starts working, the PIN lockout is cleared and their sessions end. They unlock with the new PIN.

**Colleague with no trusted phone**
1. They scan the store QR, tap "Log in", then "Forgot PIN?", and enter their username and a new PIN (entered twice).
2. The phone shows a code for every username, real or not, so the QR can't be used to find usernames.
3. A manager or moderator approves as above; the request is marked "New phone". In the same transaction this phone becomes trusted and all their other phones are revoked.

Moderators use these two flows as well, and get no password option on `/unlock`.

**Manager**
1. On their trusted phone, "Forgot your PIN?" asks for their password and a new PIN. No other manager is needed.
2. They're signed in without manager access. With no trusted phone, they use `/sign-in` (4.12) first.

A request is dropped when the person unlocks or logs in with their old PIN, when it's rejected, when a manager removes the person, and, if it came from a trusted phone, when one of their phones is revoked or forgotten. A request through the QR can't replace an open one from a trusted phone.

### 4.7 New phone (or lost device cookie)
1. Colleague scans the store QR on the phone, taps "Log in" and enters their existing username and PIN.
2. The user must belong to the link's store and be ACTIVE. Every failure shows "Wrong username or PIN."; wrong PINs have their own limits (section 5) and never lock the member's own phone.
3. No approval: the user was already approved. A new approved Device is created and a session starts.
4. In the same transaction, all the user's other devices are revoked and their sessions deleted, so a member has one phone at a time.
5. If they forgot their PIN, "Forgot PIN?" on the same page starts a reset (4.6).

### 4.8 Forgot password (manager or moderator)
For anyone with a password. The link goes only to a verified email (4.13), because a mistyped address could belong to a stranger.
1. On `/sign-in`, "Forgot password?" opens `/forgot-password`, which asks for a username or email. It always gives the same answer, so it never reveals whether an account exists.
2. On `/manage/login` we already know who they are, so "Forgot password?" emails the link without asking anything.
3. The link (`/reset-password/[token]`) works once, for 30 minutes. A new link replaces the old one. Opening it doesn't use it up; saving a new password does. Only the token's hash is stored (`PasswordResetToken`, one row per user).
4. Saving the new password deletes all the user's sessions and clears their wrong-password counts (section 5). Devices stay trusted and the PIN doesn't change. They aren't signed in: a trusted phone goes to `/unlock`, any other browser to `/sign-in`.
5. We then email "Your password was changed".

If the email isn't verified:
- On a trusted phone, they unlock with their PIN and open `/manage/login`. "Forgot password?" first has them verify the saved email with a code, then offers the link. The email can't be changed there, or a PIN alone would be enough to take over the password.
- With no trusted phone, or a mistyped or missing email, Ranok helps by hand: confirm who they are, correct `User.email` if needed (lowercase), set `emailVerifiedAt`, and have them use `/forgot-password`.

### 4.9 Removing a person
1. Manager taps Remove on a user (needs manager access). Moderators can't remove anyone. A manager has to be given another role first (4.11).
2. User status becomes DISABLED.
3. In the same database transaction, all their sessions are deleted and all their devices are revoked.
4. They are locked out on their next request.

### 4.10 Revoking a lost phone
1. A manager revokes one device of any member, or a manager or moderator revokes one of their own other devices, on the member page. Associates can't revoke their other phones yet. The phone in your hand is forgotten instead (4.14).
2. In the same transaction, `revokedAt` is set and every session on that device is deleted.
3. Setting `revokedAt` alone is not enough, because existing sessions would keep working until they time out.

### 4.11 Changing someone's role
1. On a member's page, a manager picks another role and confirms (needs manager access). Any manager can change any active member, other managers included.
2. If the person has a password, or becomes an associate, the new role starts right away.
3. Otherwise the change waits and their current role stays. Their Pulls page shows a card that opens `/role-setup`, where they add an email and password. Then the role starts, this session gets manager access, and we email a code to verify the address (4.13). Reason: a PIN alone never opens the manage area, and a manager without a password couldn't reset their PIN.
4. A manager can cancel a waiting change. Removing the person cancels it too. Setup never replaces an existing password.
5. A manager may step down. A store always keeps at least one active manager with a password, so the only one can't. The rule and the actor's own role are checked under a lock on the store, so two managers can't demote each other at once.
6. Someone demoted stays signed in and keeps their email and password, so they can still use `/sign-in`, and promoting them again needs no setup. Becoming an associate also clears manager access from their sessions. Becoming a manager drops an open PIN reset request, since managers use their password (4.6).
7. Every change is saved in `RoleChange`: who, whose, from, to and when. Managers see it as "Role history" on the member's page.

### 4.12 Manager or moderator signs in on a new device
For anyone with a password on a browser that has no trusted device, so there's no PIN screen and no QR to scan. Associates usually have no password; they use the store QR (4.3, 4.7).
1. Opens `/sign-in`. Only a browser with no session, no trusted device and no pending device sees it; the others go to `/pulls`, `/unlock` or `/pending`.
2. Enters username or email, and password.
3. The user must have a password, be ACTIVE, and not be locked. Every failure shows the same message, "Wrong username or password.", so the page never reveals whether an account exists.
4. On success a new approved Device is created for this user (`sw_device` is set, replacing any old cookie; a revoked device row left in the browser isn't touched), and a session starts with manager access, since they just typed their password. The role is still checked on every request.
5. They land on `/pulls`. Next time on this browser they only need their PIN.

### 4.13 Verifying a manager's or moderator's email
1. After signup we email a 6-digit code. If sending fails, signup still succeeds.
2. Until the email is verified (`emailVerifiedAt` on User), every manager page with the tab bar shows a card that can't be closed. The pages still work. Managers from before this existed see it too.
3. The card takes the code, sends a new one, or changes a mistyped email and sends a code to the new address. Changing the email needs manager access; sending and checking a code need only a manager's or moderator's session, so someone who forgot their password can still verify (4.8). A verified email can't be changed here.
4. A code works for 15 minutes and 5 tries, only for the address it was sent to. A new code replaces the old one. Only its hash is stored (`EmailVerification`, one row per user).
5. Sending waits 60 seconds between codes to one address, with at most 5 an hour per user and per address.

### 4.14 Forgetting this phone
1. Anyone taps "Forget this phone" in the account menu, or "Not you? Forget this phone" on the PIN screen, and confirms. No PIN is asked: this only takes access away.
2. In one transaction, this device is revoked and its sessions are deleted. An open PIN reset asked for from a trusted phone is dropped (4.6).
3. Both cookies are cleared and the phone goes to `/unlock`, which says it isn't set up for a store.
4. The account, PIN, password and other phones don't change. To use this phone again, they log in through the store QR (4.7) or `/sign-in` (4.12).

---

## 5. Brute force protection

Every try is counted before the PIN or password is compared, so guesses sent at the same time can't get past a limit. A correct one is taken back off the count.

### PIN
- Wrong PIN attempts are counted on the server (`failedPinAttempts` on User). Never trust a count kept in the browser.
- After 5 wrong tries, lock that user with `lockedUntil`. The lock gets longer each time: about 1 minute, then 5, then 15.
- A correct PIN resets the count. So does an approved PIN reset (4.6).
- Logging in through the store QR (4.7) is counted separately (in `RateLimit`), so someone outside can't lock a member's own phone: 5 wrong PINs per member and IP in 15 minutes, and 10 per member in 24 hours from anywhere. Past that even the right PIN shows "Wrong username or PIN." The member can still unlock their trusted phone, use Forgot PIN (4.6), or `/sign-in` if they have a password.

### Password
- Sign in (`/sign-in`, 4.12): wrong passwords are counted per user and IP (in `RateLimit`), not on the whole account, so someone who knows a username can't lock the real user out from elsewhere. 5 wrong tries from one IP block that user on that IP for the rest of a 15-minute window, and 20 in 24 hours block it for the day. A backstop of 100 wrong tries in 24 hours across all IPs blocks the user everywhere, to stop guessing spread over many IPs. While blocked the password isn't checked, and the page shows the same "Wrong username or password." as any other failure. `failedPasswordAttempts` and `passwordLockedUntil` on User are no longer used.
- Manager access (`/manage/login`, 4.5): counted on the Session instead (`Session.failedPasswordAttempts`), so nobody can lock a manager out of manager access from outside. After 5 wrong tries the session is deleted and they unlock with their PIN again. A correct password resets the count. It doesn't read or write the User lock fields. Wrong passwords are also counted per user across sessions: at 20 in 24 hours, manager access is refused even with the right password until old misses age out, so re-unlocking with the PIN can't reset the count.

### PIN reset
- Asking (4.6): 5 per user in an hour from a trusted phone. Through the QR: 10 per IP in 15 minutes and 30 per join link in an hour, plus 5 per user in an hour. Over that last limit nothing is saved, but the phone still shows a code.
- Resetting the PIN with a password shares its wrong-password counts with `/sign-in`, so it gives no extra guesses.

### Password reset
- Asking for a link (4.8): 5 per IP in 15 minutes, and 3 per user in an hour. Over the user limit nothing is sent, but `/forgot-password` still gives the same answer.
- Saving a new password: 10 per IP in 15 minutes.
- A successful reset clears the user's wrong-password counts for `/sign-in` and `/manage/login`. Otherwise the new password would still be refused after earlier wrong tries.

### Storing secrets
- PINs and passwords are stored only as hashes (bcrypt or argon2).
- Session tokens and device tokens are stored only as hashes (sha256 is fine since they are long random values).
- The one exception is store join link tokens (`StoreInvite.token`), stored as plain text so the invite page can show the same QR again. They are public by design (printed on the wall), and joining still needs manager approval. They are still long random values (32 bytes, base64url). Everything else stays hashed.

---

## 6. Cookies

- `sw_device`: httpOnly, Secure, SameSite=Lax, about 90 days, renewed on use.
- `sw_session`: httpOnly, Secure, SameSite=Lax, max age matches the session's absolute limit.
- Cookies only carry random keys. The database decides if they are valid.

---

## 7. Known issues and open questions

- **iOS home screen and cookies.** On iPhone, an app added to the home screen may not share cookies with Safari. A colleague who joins in Safari through the QR and then adds the app to the home screen may open it with no device token. Test this on a real iPhone. The member can scan the QR again and use "Log in" (4.7), which revokes the Safari device.
- **Offline.** PIN checks need a network connection. For version 1, show a clear "No connection" message. Offline unlock is a later feature.
- **Phone number.** Required on every user and unique. Stored as E.164 (for example `+12155551234`). Used for the daily pull text to managers and moderators who turned it on.
- **Username** is unique across the whole app, not per store.
