# Plan: PIN and password reset

Status: proposal. Built so far: Resend sending, email verification (auth-flow 4.13) and Phase 2, password reset (4.8). Covers `docs/auth-flow.md` 4.6 (Forgot PIN) and 4.8 (Forgot password).

Phase 1 (PIN) is what's left.

## Decisions already made

- A manager's Reset PIN logs the person out right away, clears their PIN lockout, and expires after 24 hours if it isn't used.
- Until a new PIN is set, or the 24 hours run out, the old PIN still works. This covers a reset tapped by mistake.
- No trusted phone: the colleague re-joins through the store QR, sets a new PIN, and that phone waits for manager approval.
- Anyone with a password who forgets their PIN resets it themselves with their password. No other manager is needed.
- Password reset goes by email through Resend.
- Anyone with a password must have an email.
- Reset links go only to a verified email (`User.emailVerifiedAt`).

---

## Phase 1: Reset PIN

### Schema change (Ranok)

One nullable column on `User`:

- `pinResetAt DateTime?`: when a manager requested the reset. Null means no reset. The reset is active while `now < pinResetAt + PIN_RESET_TTL_MS` (24h, in `auth-config.ts`).

There's no separate "expired" flag: an expired reset just means `pinResetAt` is old, and it's cleared the next time it's touched. No new table. A reset phone uses the existing `Device.approvedAt = null` state.

### Flow A: forgot PIN, trusted phone (the common case)

1. The colleague tells the manager.
2. On `/manage/members/[id]`, the manager opens the actions menu and taps **Reset PIN**, then confirms in an `AlertDialog`. This needs manager access. In one transaction:
   - `pinResetAt = now`, `failedPinAttempts = 0`, `lockedUntil = null`
   - delete all of the user's sessions
3. The member detail page shows "PIN reset requested · expires 3:40 PM tomorrow", with a **Cancel reset** button (sets `pinResetAt = null`).
4. The colleague opens the app and lands on `/unlock`. The trusted device and an active reset show a **Set a new PIN** form (PIN + Confirm PIN, reusing `PinInput` and the mismatch refine from register/join). Under it is a small link, "I remember my PIN", which shows the normal PIN form.
5. On submit (`setNewPin`), in one transaction: save the new `pinHash`, set `pinResetAt = null`, reset the lockout fields, replace the device's session, and touch `lastSeenAt`. This mirrors the end of `unlockWithPin`. They land on `/pulls`.
6. If they use the old PIN instead, `unlockWithPin` works as usual. A correct old PIN leaves the reset in place until it expires, so it doesn't cancel what the manager asked for.

Rules:
- Managers can't reset another manager's PIN, or their own. `memberActionKind` already limits actions to `active` non-managers; Reset PIN follows it. Managers use Flow C.
- `setNewPin` throws `FORBIDDEN` unless the device is trusted (same checks as `unlockWithPin`), the user is ACTIVE, and the reset is active. It's an action called without the page, so it checks all of this itself.
- Add a per-device rate limit for `setNewPin` (`pinResetDevice`, for example 10 per 15 min) as a backstop.

### Flow B: forgot PIN, no trusted phone

The colleague has no trusted phone (lost, wiped, or the iOS home-screen cookie issue in auth-flow 7).

1. The manager taps Reset PIN, same as Flow A.
2. The colleague scans the store QR, taps **Log in**, then **Forgot PIN?** under the rejoin form.
3. They enter their username and a new PIN (twice). New action: `requestPinResetDevice`.
4. If the username belongs to this store, is ACTIVE and has an active reset: create a `Device` with `approvedAt = null` and set `sw_device`. Existing devices and the old PIN are left alone for now. The phone shows `/pending`, and `getDevice()` already returns `pending` for an unapproved device.
5. The new PIN is saved now, in a new column (see below), so the colleague doesn't have to remember it until approval.
6. The manager sees "New phone waiting" for that person on Members and the member detail page, and taps **Approve phone**. In one transaction (one phone per member, as in 4.7): approve the device, revoke the user's other devices, delete their sessions, move the pending PIN into `pinHash`, and clear `pinResetAt` and the lockout.
7. The colleague's phone goes from `/pending` to `/unlock`, and they enter the new PIN.

Step 5 needs a second nullable column, `pendingPinHash String?` on `User`. Without it, the colleague would set a PIN after approval, which means coming back to the phone later. Holding the hash until a manager approves is simpler for them. Ranok decides whether to add it. The alternative is that after approval the phone sees an active reset and shows the Flow A form.

Rules:
- Every failure shows the same message as the rejoin form, so the public QR can't confirm usernames. Use the `rejoinIp` limit plus a per-token limit.
- Leftover leak: a valid request goes to `/pending` and an invalid one doesn't. That only shows that this username has a reset requested in the last 24 hours, and the manager still has to approve the phone. Acceptable; noted in `docs/decisions.md`.
- "Approve phone" is a new device-level approval, separate from `approveMember`, which only handles PENDING users. Add it to `lib/store/members.ts` next to `revokeMemberDevice`, with the same `lockMember` row lock.
- **Reject phone** deletes the waiting device and clears `pendingPinHash`.
- If the reset expires before approval, the waiting device stays, but Approve refuses with "The PIN reset expired. Reset it again." Without that, an expired reset could still swap the PIN.
- Pending phones count toward the Members tab badge, like pending members.

### Flow C: someone with a password forgets their PIN

1. On `/unlock`, users with a `passwordHash` see "Forgot your PIN? **Use your password**" in place of "Ask your manager".
2. This opens a form on the same page: password, new PIN, Confirm PIN. New action: `resetPinWithPassword`.
3. The password is checked against the `/sign-in` limits, using the same keys (`SIGN_IN_FAILURES`: per user and IP, daily, and per user). Misses here and on `/sign-in` share one budget, so the form can't be used to get extra password guesses.
4. A correct password saves the new PIN, clears `pinResetAt` and the PIN lockout, and starts a session without manager access (like any PIN unlock). Manager pages still ask for the password.
5. It only works on a trusted device, so it's a PIN reset, not a new way to sign in.

### Code layout

- `lib/auth/pin-reset.ts`: `requestPinReset`, `cancelPinReset`, `setNewPin`, `resetPinWithPassword`, `requestPinResetDevice`, plus pure `isPinResetActive(pinResetAt, now)`.
- `lib/store/members.ts`: `approveMemberDevice`, `rejectMemberDevice`. Extend `getMember` / `listMembers` with reset status and waiting phones.
- `lib/auth/session.ts`: `getDevice()` returns `pinReset: { expiresAt } | null` on the `trusted` state, so `UnlockContent` can choose the form without a second query.
- `lib/validations/pin-reset.validation.ts`: new PIN + confirm (reuse the PIN schema and refine), username + new PIN, password + new PIN.
- `actions/pin-reset.action.ts` (guest/device side) and new actions in `actions/members.action.ts` (manager side), all with `createAction`.
- `components/auth/new-pin-form.tsx`, `components/auth/password-pin-form.tsx`, `components/auth/pin-reset-device-form.tsx`, each with `method="post"`.
- `components/manage/member-actions.tsx`: Reset PIN item and confirm copy. `components/manage/device-actions.tsx`: Approve / Reject phone.

### Tests

- Pure: `isPinResetActive` at the edges (exactly 24h, null, future).
- DB (`TEST_DATABASE_URL`):
  - reset clears the lockout and deletes sessions
  - `setNewPin` is refused with no reset, an expired reset, an untrusted device, or a DISABLED user
  - the old PIN still unlocks during a reset
  - Approve phone revokes other devices and is refused after expiry
  - `resetPinWithPassword` counts toward the `/sign-in` limits

---

## Phase 2: Password reset by email

Built. See `docs/auth-flow.md` 4.8 and section 5.

---

## Docs to update when built

- `docs/auth-flow.md`: rewrite 4.6 (Flows A–C) and 4.7 (Forgot PIN on rejoin).
- `docs/decisions.md`: entries for the 24h reset with the old PIN still working, the phone approval for Flow B, and password→PIN sharing the `/sign-in` limits. Remove reset PIN from "Not built yet".
- `docs/FEATURES.md`: move Forgot PIN out of planned.

## Open questions

1. Flow B: add `pendingPinHash` (they set the PIN when asking), or set the PIN after approval (no extra column, but they come back to the phone)?
2. Flow C: should a password→PIN reset also give manager access for 15 minutes, as `/sign-in` does? This plan says no.
3. Is 24h the right length for a PIN reset?
