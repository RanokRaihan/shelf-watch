import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRoleSetup, getSession } from "@/lib/auth/session";
import { roleNoun } from "@/lib/format/role";
import { cn } from "@/lib/utils";

// Rendered by the layout, so it doesn't guard; each page calls `requireSession()`.
export async function RoleSetupCard() {
  const auth = await getSession();
  const change = auth && (await getRoleSetup(auth));
  if (!change) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>
            {change.changedBy.name} made you {roleNoun(change.toRole)}
          </h2>
        </CardTitle>
        <CardDescription className="text-base">
          Add an email and password to start your new role.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link href="/role-setup" className={cn(buttonVariants(), "h-12 w-full text-base")}>
          Set up
        </Link>
      </CardContent>
    </Card>
  );
}
