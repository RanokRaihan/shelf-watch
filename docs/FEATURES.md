# ShelfWatch: where the app stands

A quick snapshot as of 2026-11-17. For how things work, see `docs/auth-flow.md` and `docs/decisions.md`.

## Built

- Create a store and manager account [`/register`]
- Join a store from the wall QR or link, then wait for approval [`/join/[token]`, `/pending`]
- Show, print and rotate the store's join link and QR [`/manage/members/invite`]
- Unlock with a 4-digit PIN, with lockout after wrong tries [`/unlock`]
- Manager sign-in with password on a new browser [`/sign-in`]
- Member login on a new phone (or after losing the device cookie) with username + PIN from the store QR; other phones are logged out [`/join/[token]`]
- Manager access by password for 15 minutes, plus Lock [`/manage/login`]
- Verify the manager's email with an emailed code, or change a mistyped one [`/manage`]
- Reset a forgotten password with an emailed link [`/forgot-password`, `/manage/login`]
- Reset a forgotten PIN: a colleague asks and a manager or moderator approves with a code; a manager uses their password [`/unlock`, `/join/[token]`, `/manage/members`]
- Log out (keeps the phone trusted) [user menu]
- Three roles (manager, moderator, associate) with one permission table; nobody can be made a moderator in the app yet
- Approve and reject members (managers and moderators), remove members (managers) [`/manage/members`]
- See a member's active sessions, sign one out, revoke a lost phone [`/manage/members/[id]`]
- Scan a barcode with the camera, or type the number [`/scan`]
- Look up the product (our database first, then Open Food Facts) and save it [`/scan`]
- Set a pull date with quick offsets (1 week to 2 months) and shelf location [`/scan`]
- Today, Previous (overdue) and Upcoming pull lists with counts [`/pulls`, `/pulls/previous`, `/pulls/upcoming`]
- Mark an item Pulled (with how many units) or Skipped, with Undo [`/pulls`]
- Delete a pull item, with Undo [`/pulls`, `/pulls/previous`, `/pulls/upcoming`]
- Landing page and light/dark mode [`/`]

## Partially built

- Manager overview [`/manage`]: placeholder welcome text only; the dashboard isn't built.
- Product lookup [`/scan`]: only Open Food Facts; UPCitemdb is in the schema but has no provider.

## Not built yet

### Should Have

- Store settings: name, timezone, default lead days (planned): timezone drives every pull list and can't be changed after signup.
- Edit a pull item (suggested): today a wrong date means deleting the item and scanning again.
- Restore a removed member (planned): removing someone by mistake can't be undone.
- Change someone's role (planned): a store has only its founding manager, and moderators can't be assigned in the app.
- Set a password for a moderator (planned): without one they can't open the manage area.
- "No connection" message (planned): the PIN check needs the network, and staff should see why it fails.
- Installable app with a home-screen icon (planned, PWA manifest): makes daily opening on a phone one tap.

### Could Have

- Manager dashboard with store stats (planned): useful once there's real data to show.
- Notifications for due items (planned, on hold until Ranok says so): the lists work without them.
- Analytics and reports (planned, on hold until Ranok says so): only matters after real use.
- Let people revoke their own lost phone (planned, "later" in auth-flow): managers and moderators can already do it for their own.
- Offline PIN unlock (planned, "later" in auth-flow): a nice-to-have for dead zones in the back room.
- Filter or sort the pull list by aisle (suggested): faster shelf walks in big stores; aisle is already saved.
- Printable pull list (suggested): some teams walk the floor with paper.
