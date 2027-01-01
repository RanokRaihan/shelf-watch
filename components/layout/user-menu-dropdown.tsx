"use client";

import { LayoutDashboard, LogOut, Smartphone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { logoutAction } from "@/actions/logout.action";
import { ForgetPhoneDialog } from "@/components/auth/forget-phone-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { initials } from "@/lib/format/initials";

type UserMenuDropdownProps = {
  name: string;
  storeName: string;
  canOpenManage: boolean;
};

type NavLink = {
  href: "/manage";
  label: string;
  icon: LucideIcon;
  manageOnly?: boolean;
};

// Page links in the menu. Add an entry here for a new page; `manageOnly`
// hides it from people who can't open the manage area. Hiding is only for looks: each page checks the
// permission itself.
const links: NavLink[] = [
  { href: "/manage", label: "Manage store", icon: LayoutDashboard, manageOnly: true },
];

const itemClass = "h-11 gap-3 px-3 text-base";

export function UserMenuDropdown({ name, storeName, canOpenManage }: UserMenuDropdownProps) {
  const [isPending, startTransition] = useTransition();
  const [isForgetOpen, setIsForgetOpen] = useState(false);
  const visible = links.filter((link) => canOpenManage || !link.manageOnly);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Account menu"
          className="flex size-10 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {initials(name)}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5 px-3 py-2">
              <span className="text-base font-semibold text-foreground">{name}</span>
              <span className="text-sm font-normal">{storeName}</span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />

          {visible.length > 0 ? (
            <>
              <DropdownMenuGroup>
                {visible.map(({ href, label, icon: Icon }) => (
                  <DropdownMenuItem key={href} className={itemClass} render={<Link href={href} />}>
                    <Icon aria-hidden="true" className="size-5" />
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}

          <DropdownMenuItem
            className={itemClass}
            disabled={isPending}
            // Keep the menu open so "Logging out…" shows until the redirect.
            closeOnClick={false}
            onClick={() =>
              startTransition(async () => {
                const result = await logoutAction();
                if (result && !result.ok) toast.error(result.error.message);
              })
            }
          >
            <LogOut aria-hidden="true" className="size-5" />
            {isPending ? "Logging out…" : "Log out"}
          </DropdownMenuItem>
          <DropdownMenuItem
            className={itemClass}
            disabled={isPending}
            onClick={() => setIsForgetOpen(true)}
          >
            <Smartphone aria-hidden="true" className="size-5" />
            Forget this phone
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ForgetPhoneDialog open={isForgetOpen} onOpenChange={setIsForgetOpen} />
    </>
  );
}
