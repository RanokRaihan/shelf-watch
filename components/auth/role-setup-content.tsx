import { RoleSetupForm } from "@/components/auth/role-setup-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRoleSetup } from "@/lib/auth/session";
import { roleNoun } from "@/lib/format/role";

// Only someone whose new role waits for a password gets here; others go to /pulls.
export async function RoleSetupContent() {
  const { toRole, changedBy } = await requireRoleSetup();

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Add an email and password</h1>
        </CardTitle>
        <CardDescription className="text-base">
          {changedBy.name} made you {roleNoun(toRole)}. The manage area needs a password. You&apos;ll
          still use your PIN for everyday work.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RoleSetupForm />
      </CardContent>
    </Card>
  );
}

export function RoleSetupSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6"
    >
      <div className="h-7 w-60 animate-pulse rounded-md bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-md bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
