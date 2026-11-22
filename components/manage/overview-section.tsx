import { cn } from "@/lib/utils";

// A titled block on the manager Overview.
export function OverviewSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = `overview-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OverviewSectionSkeleton({ className }: { className?: string }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-7 w-32 animate-pulse rounded-md bg-muted" />
      <div className={cn("h-32 animate-pulse rounded-xl bg-muted", className)} />
    </div>
  );
}

// A big number with a label under it.
export function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="flex flex-col">
      <span className={cn("text-2xl font-semibold tabular-nums", className)}>{value}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}
