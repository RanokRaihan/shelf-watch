import { ArrowLeft, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import type { UserStatus } from "@/app/generated/prisma/client";
import { DeviceActionButton } from "@/components/manage/device-actions";
import { MemberActions } from "@/components/manage/member-actions";
import { MemberAvatar, StatusPill } from "@/components/manage/member-row";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ActiveSession,
  getMember,
  listActiveSessions,
  memberActions,
  listMemberPhones,
  type MemberPhone,
} from "@/lib/store/members";
import { listRoleChanges, type RoleHistoryEntry } from "@/lib/store/roles";
import { formatPhone } from "@/lib/format/phone";
import { timeAgo } from "@/lib/format/relative-time";
import { roleLabel } from "@/lib/format/role";
import { can } from "@/lib/auth/permissions";
import { isDeviceExpired, requirePermission } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

function deviceState(device: MemberPhone, now: Date): { status: UserStatus; label: string } {
  if (device.revokedAt) return { status: "DISABLED", label: "Revoked" };
  if (isDeviceExpired(device, now.getTime())) return { status: "DISABLED", label: "Expired" };
  if (!device.approvedAt) return { status: "PENDING", label: "Waiting" };
  return { status: "ACTIVE", label: "Active" };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-base break-words">{children}</dd>
    </div>
  );
}

// Small tag next to a session's phone name ("This phone", "Manager access").
function SessionTag({ children, accent }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium",
        accent ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function ActiveSessionsCard({
  userId,
  name,
  sessions,
  now,
  dateTimeFormat,
}: {
  userId: string;
  name: string;
  sessions: ActiveSession[];
  now: Date;
  dateTimeFormat: Intl.DateTimeFormat;
}) {
  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">
          Active sessions
          {sessions.length > 0 ? (
            <span className="font-normal text-muted-foreground"> ({sessions.length})</span>
          ) : null}
        </CardTitle>
      </CardHeader>
      {sessions.length === 0 ? (
        <CardContent className="pb-4">
          <p className="text-base text-muted-foreground">Not signed in right now.</p>
        </CardContent>
      ) : (
        <ul className="divide-y border-t">
          {sessions.map((session) => (
            <li key={session.deviceId} className="flex items-start gap-3 px-4 py-3">
              <Smartphone
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-muted-foreground"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-base font-medium">{session.deviceLabel ?? "Phone"}</p>
                  {session.isCurrent ? <SessionTag>This phone</SessionTag> : null}
                  {session.hasManagerAccess ? (
                    <SessionTag accent>
                      <ShieldCheck aria-hidden="true" className="size-3.5" />
                      Manager access
                    </SessionTag>
                  ) : null}
                </div>
                <p className="text-sm text-muted-foreground">
                  Signed in {dateTimeFormat.format(session.createdAt)} · Active{" "}
                  {timeAgo(session.lastActiveAt, now)}
                </p>
              </div>
              {session.isCurrent ? null : (
                <DeviceActionButton
                  userId={userId}
                  deviceId={session.deviceId}
                  name={name}
                  deviceLabel={session.deviceLabel}
                  kind="sign-out"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RoleHistoryCard({
  changes,
  dateFormat,
}: {
  changes: RoleHistoryEntry[];
  dateFormat: Intl.DateTimeFormat;
}) {
  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Role history</CardTitle>
      </CardHeader>
      <ul className="divide-y border-t">
        {changes.map((change) => (
          <li key={change.id} className="flex flex-col gap-0.5 px-4 py-3">
            <p className="text-base font-medium">
              {roleLabel(change.fromRole)} to {roleLabel(change.toRole)}
            </p>
            <p className="text-sm text-muted-foreground">
              By {change.changedBy.name}, {dateFormat.format(change.createdAt)}
              {change.cancelledAt
                ? " · Cancelled"
                : change.appliedAt
                  ? null
                  : " · Waiting for a password"}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BackLink() {
  return (
    <Link
      href="/manage/members"
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "-ml-3 h-12 self-start gap-2 px-3 text-base",
      )}
    >
      <ArrowLeft aria-hidden="true" className="size-5" />
      Members
    </Link>
  );
}

// `/manage/members/[id]`: one member's details, active sessions and devices, with the same ⋯
// actions as the list. Only members of the viewer's own store are found;
// anything else is a 404. Someone else's phones and sessions need `devices.manageOthers`.
// Reads cookies and params, so render it inside Suspense.
export async function MemberDetail({ params }: { params: Promise<{ id: string }> }) {
  const { user, session, device: currentDevice } = await requirePermission("members.view");
  const { id } = await params;
  const now = new Date();
  const isYou = id === user.id;
  const showPhones = isYou || can(user.role, "devices.manageOthers");
  const [member, sessions, phones, roleChanges] = await Promise.all([
    getMember(user.storeId, id),
    showPhones ? listActiveSessions(user.storeId, id, session.id, now) : [],
    showPhones ? listMemberPhones(user.storeId, id) : [],
    can(user.role, "members.changeRole") ? listRoleChanges(user.storeId, id) : [],
  ]);
  if (!member) notFound();

  const actions = memberActions(user, member);
  const hasActions = actions.canApprove || actions.canRemove || actions.roles.length > 0;
  const waiting = roleChanges.find((change) => !change.appliedAt && !change.cancelledAt);
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: user.store.timezone,
  });
  const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: user.store.timezone,
  });

  return (
    <>
      <div className="flex flex-col gap-4">
        <BackLink />
        <div className="flex items-center gap-4">
          <MemberAvatar name={member.name} className="size-14 text-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">
              {member.name}
              {isYou ? (
                <span className="font-normal text-muted-foreground"> (you)</span>
              ) : null}
            </h1>
            <div className="flex items-center gap-2">
              <StatusPill status={member.status} />
              <span className="text-sm text-muted-foreground">{roleLabel(member.role)}</span>
            </div>
          </div>
          {hasActions ? (
            <MemberActions
              userId={member.id}
              name={member.name}
              role={member.role}
              isYou={isYou}
              actions={actions}
              isWaiting={!!waiting}
            />
          ) : null}
        </div>
        {waiting ? (
          <p className="text-base text-muted-foreground">
            Becomes {roleLabel(waiting.toRole).toLowerCase()} once they add an email and password.
            They&apos;ll see how on their Pulls page.
          </p>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Username">@{member.username}</Field>
            <Field label="Role">{roleLabel(member.role)}</Field>
            <Field label="Phone">
              <a href={`tel:${member.phone}`} className="underline-offset-4 hover:underline">
                {formatPhone(member.phone)}
              </a>
            </Field>
            {member.email ? <Field label="Email">{member.email}</Field> : null}
            <Field label="Joined">{dateFormat.format(member.createdAt)}</Field>
            <Field label="Approved">
              {member.approvedAt ? dateFormat.format(member.approvedAt) : "Not yet"}
            </Field>
          </dl>
        </CardContent>
      </Card>

      {showPhones && member.status === "ACTIVE" ? (
        <ActiveSessionsCard
          userId={member.id}
          name={member.name}
          sessions={sessions}
          now={now}
          dateTimeFormat={dateTimeFormat}
        />
      ) : null}

      {showPhones ? (
        <Card className="pb-0">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Phones</CardTitle>
          </CardHeader>
          {phones.length === 0 ? (
            <CardContent className="pb-4">
              <p className="text-base text-muted-foreground">No phones set up.</p>
            </CardContent>
          ) : (
            <ul className="divide-y border-t">
              {phones.map((device) => {
                const state = deviceState(device, now);
                const isCurrent = device.id === currentDevice.id;
                const canRevoke = member.status === "ACTIVE" && !device.revokedAt && !isCurrent;
                return (
                  <li key={device.id} className="flex items-center gap-3 px-4 py-3">
                    <Smartphone aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-medium">{device.label ?? "Phone"}</p>
                        {isCurrent ? <SessionTag>This phone</SessionTag> : null}
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        Added {dateFormat.format(device.createdAt)}
                        {device.lastSeenAt
                          ? ` · Last seen ${dateTimeFormat.format(device.lastSeenAt)}`
                          : null}
                      </p>
                    </div>
                    <StatusPill status={state.status} label={state.label} />
                    {canRevoke ? (
                      <DeviceActionButton
                        userId={member.id}
                        deviceId={device.id}
                        name={member.name}
                        deviceLabel={device.label}
                        kind="revoke"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      {roleChanges.length > 0 ? (
        <RoleHistoryCard changes={roleChanges} dateFormat={dateTimeFormat} />
      ) : null}
    </>
  );
}

export function MemberDetailSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="flex flex-col gap-4">
        <div className="h-12 w-32 animate-pulse rounded-md bg-muted" />
        <div className="flex items-center gap-4">
          <div className="size-14 animate-pulse rounded-full bg-muted" />
          <div className="flex flex-col gap-2">
            <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
            <div className="h-6 w-32 animate-pulse rounded-md bg-muted" />
          </div>
        </div>
      </div>
      <div className="h-56 animate-pulse rounded-xl bg-muted" />
      <div className="h-32 animate-pulse rounded-xl bg-muted" />
      <div className="h-32 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
