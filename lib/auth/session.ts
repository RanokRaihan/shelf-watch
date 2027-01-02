import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import {
  ACTIVE_TOUCH_MS,
  DEVICE_COOKIE,
  DEVICE_TTL_MS,
  IDLE_TIMEOUT_MS,
  SESSION_COOKIE,
  SESSION_TTL_MS,
} from "@/lib/auth/auth-config";
import { can, type ManagePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import { hashToken } from "@/lib/auth/tokens";
import { getOpenRoleChange, type OpenRoleChange } from "@/lib/store/roles";

const baseCookie = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  // Secure only in production, so testing on a phone over LAN http still works.
  secure: process.env.NODE_ENV === "production",
} as const;

/**
 * Sets only `sw_device`, for a device that has no session yet (a colleague
 * who just joined and waits for approval, docs/auth-flow.md 4.3). Server
 * actions / route handlers only.
 */
export async function setDeviceCookie(deviceToken: string): Promise<void> {
  (await cookies()).set(DEVICE_COOKIE, deviceToken, {
    ...baseCookie,
    maxAge: DEVICE_TTL_MS / 1000,
  });
}

/**
 * Sets `sw_device` and `sw_session`. Only works in a server action or route
 * handler; Server Components can't set cookies.
 */
export async function setAuthCookies(tokens: {
  deviceToken: string;
  sessionToken: string;
}): Promise<void> {
  await setDeviceCookie(tokens.deviceToken);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, tokens.sessionToken, {
    ...baseCookie,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

/**
 * Logout (docs/auth-flow.md 2: "the user locks or logs out"). Deletes this
 * phone's Session row and the `sw_session` cookie. The device stays trusted,
 * so next time the user only needs their PIN. Safe to call with no session.
 * Server actions / route handlers only, since it deletes a cookie.
 */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    // deleteMany so an already-ended session doesn't throw.
    await db.session.deleteMany({ where: { id: hashToken(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

/**
 * True when the device hasn't been used within `DEVICE_TTL_MS` (or, if never
 * used, since it was created). The cookie's max age is enforced only by the
 * browser, so the server treats an expired device as revoked.
 */
export function isDeviceExpired(
  device: { lastSeenAt: Date | null; createdAt: Date },
  now: number = Date.now(),
): boolean {
  return now - (device.lastSeenAt ?? device.createdAt).getTime() > DEVICE_TTL_MS;
}

const sessionInclude = {
  user: {
    select: {
      id: true,
      storeId: true,
      name: true,
      username: true,
      role: true,
      status: true,
      passwordHash: true,
      store: { select: { id: true, name: true, timezone: true, defaultLeadDays: true } },
    },
  },
  device: {
    select: {
      id: true,
      storeId: true,
      approvedAt: true,
      revokedAt: true,
      lastSeenAt: true,
      createdAt: true,
    },
  },
} as const;

async function loadSession(id: string) {
  return db.session.findUnique({ where: { id }, include: sessionInclude });
}

type LoadedSession = NonNullable<Awaited<ReturnType<typeof loadSession>>>;

export type AuthContext = {
  user: Omit<LoadedSession["user"], "passwordHash"> & { hasPassword: boolean };
  device: LoadedSession["device"];
  session: Omit<LoadedSession, "user" | "device">;
};

/**
 * The per-request check from docs/auth-flow.md section 3. Returns the user,
 * device and session, or null if there is no valid session. Role and status
 * come from the database on every call. Doesn't touch cookies, so it works in
 * Server Components too. `cache` shares one read between the sections of a page render.
 */
export const getSession = cache(async (): Promise<AuthContext | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const row = await loadSession(hashToken(token));
  if (!row) return null;

  const now = Date.now();
  const { user: account, device, ...session } = row;
  const { passwordHash, ...rest } = account;
  const user = { ...rest, hasPassword: passwordHash !== null };

  const expired = session.expiresAt.getTime() <= now;
  const idle = now - session.lastActiveAt.getTime() > IDLE_TIMEOUT_MS;
  if (expired || idle) {
    // An ended session is deleted, not just marked. deleteMany so a
    // concurrent request that already deleted it doesn't throw.
    await db.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  if (device.revokedAt || !device.approvedAt || isDeviceExpired(device, now)) return null;
  if (user.status !== "ACTIVE") return null;

  if (now - session.lastActiveAt.getTime() > ACTIVE_TOUCH_MS) {
    const at = new Date(now);
    await db.$transaction([
      db.session.update({ where: { id: session.id }, data: { lastActiveAt: at } }),
      db.device.update({ where: { id: device.id }, data: { lastSeenAt: at } }),
    ]);
    session.lastActiveAt = at;
  }

  return { user, device, session };
});

/** Like `getSession`, but sends the user to `/unlock` when there is none. */
export async function requireSession(): Promise<AuthContext> {
  const auth = await getSession();
  if (!auth) redirect("/unlock");
  return auth;
}

/** Whether this person can get into the manage area at all. Without a password they can't. */
export function canOpenManage(auth: AuthContext): boolean {
  return can(auth.user.role, "manage.open") && auth.user.hasPassword;
}

/** May open the manage area, and confirmed their password in the last 15 minutes (4.5). */
export function hasManagerAccess(auth: AuthContext): boolean {
  return (
    canOpenManage(auth) &&
    !!auth.session.managerUntil &&
    auth.session.managerUntil.getTime() > Date.now()
  );
}

/**
 * Guard for the manage area's pages and actions (docs/auth-flow.md 3, second helper). No session
 * goes to `/unlock`, someone who can't open the manage area to `/pulls`, someone without this
 * permission to `/manage`, and expired access to `/manage/login`, which returns to `next` afterwards.
 */
export async function requirePermission(
  permission: ManagePermission,
  { next }: { next?: string } = {},
): Promise<AuthContext> {
  const auth = await requireSession();
  if (!canOpenManage(auth)) redirect("/pulls");
  if (!can(auth.user.role, permission)) redirect("/manage");
  if (!hasManagerAccess(auth)) {
    redirect(next ? `/manage/login?next=${encodeURIComponent(next)}` : "/manage/login");
  }
  return auth;
}

/**
 * Guard for `/manage/login`: only someone who can open the manage area but has no current manager
 * access sees it. Someone who already has access goes to `next` (a safe `/manage` path).
 */
export async function requireManagerLogin(next = "/manage"): Promise<AuthContext> {
  const auth = await requireManagerSession();
  if (hasManagerAccess(auth)) redirect(next);
  return auth;
}

/** A signed-in manager or moderator, with or without a recent password. Only for what a PIN alone may do. */
export async function requireManagerSession(): Promise<AuthContext> {
  const auth = await requireSession();
  if (!canOpenManage(auth)) redirect("/pulls");
  return auth;
}

/** The role waiting for this person to add an email and password (4.11), or null. */
export async function getRoleSetup(auth: AuthContext): Promise<OpenRoleChange | null> {
  return auth.user.hasPassword ? null : getOpenRoleChange(auth.user.id);
}

/** Guard for `/role-setup`: only someone with a role waiting for a password. Others go to `/pulls`. */
export async function requireRoleSetup(): Promise<OpenRoleChange> {
  const change = await getRoleSetup(await requireSession());
  if (!change) redirect("/pulls");
  return change;
}

const deviceInclude = {
  user: {
    select: {
      name: true,
      username: true,
      status: true,
      role: true,
      pinResetRequest: { select: { code: true, expiresAt: true, newDeviceTokenHash: true } },
    },
  },
  store: { select: { name: true } },
} as const;

type DeviceOwner = {
  user: { name: string; username: string };
  store: { name: string };
};

export type DeviceState =
  | { state: "none" }
  | { state: "revoked" }
  | ({ state: "pending" } & DeviceOwner)
  | ({
      state: "trusted";
      isManager: boolean;
      /** Code of a PIN reset this phone asked for, while it waits for a manager. */
      pinResetCode: string | null;
    } & DeviceOwner);

/**
 * What the `sw_device` cookie says about this phone. Read only: doesn't set
 * cookies or touch `lastSeenAt`, so it works in Server Components.
 * - `none`: no cookie, or no matching device
 * - `revoked`: device revoked or expired, or its user is disabled
 * - `pending`: device or user still waiting for manager approval
 * - `trusted`: approved device of an ACTIVE user, ready for the PIN screen
 */
export async function getDevice(): Promise<DeviceState> {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token) return { state: "none" };

  const device = await db.device.findUnique({
    where: { tokenHash: hashToken(token) },
    include: deviceInclude,
  });
  if (!device) return { state: "none" };

  const { user, store } = device;
  if (device.revokedAt || isDeviceExpired(device) || user.status === "DISABLED") {
    return { state: "revoked" };
  }

  const owner = { user: { name: user.name, username: user.username }, store };
  if (!device.approvedAt || user.status === "PENDING") {
    return { state: "pending", ...owner };
  }
  const request = user.pinResetRequest;
  const isWaiting =
    !!request && !request.newDeviceTokenHash && request.expiresAt.getTime() > Date.now();
  return {
    state: "trusted",
    isManager: user.role === "MANAGER",
    pinResetCode: isWaiting ? request.code : null,
    ...owner,
  };
}

export type EntryRoute = "/pulls" | "/unlock" | "/pending";

/**
 * Where `/` should send this visitor: `/pulls` with a valid session,
 * `/unlock` for a trusted device, `/pending` for a device waiting for
 * approval, or null to show the landing page.
 */
export async function getEntryRoute(): Promise<EntryRoute | null> {
  if (await getSession()) return "/pulls";
  const device = await getDevice();
  if (device.state === "trusted") return "/unlock";
  if (device.state === "pending") return "/pending";
  return null;
}

/**
 * Guard for guest-only pages (`/register`, `/join/[token]`, `/sign-in`).
 * Sends a signed-in phone to `/pulls`, a trusted device to `/unlock` and a
 * pending one to `/pending`. Call it in the page's Suspense child, before rendering content.
 */
export async function requireGuest(): Promise<void> {
  const route = await getEntryRoute();
  if (route) redirect(route);
}

/** Guard for pages open to guests and signed-in people alike (password reset). Redirects nobody. */
export async function allowAnyone(): Promise<void> {
  await connection();
}

/**
 * Same rule as `requireGuest`, for mutations: throws a FORBIDDEN `AppError`
 * instead of redirecting, so the form shows the message. Server actions can be
 * called without the page, so guest-only mutations must call this themselves.
 */
export async function assertGuest(): Promise<void> {
  const route = await getEntryRoute();
  if (route === "/pulls") {
    throw new AppError("FORBIDDEN", "You're already signed in.");
  }
  if (route === "/unlock") {
    throw new AppError(
      "FORBIDDEN",
      "This phone is already set up for a store. Unlock it with your PIN.",
    );
  }
  if (route === "/pending") {
    throw new AppError(
      "FORBIDDEN",
      "This phone is already waiting for approval.",
    );
  }
}
