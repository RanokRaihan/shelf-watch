import { EditRequestList } from "@/components/manage/edit-request-list";
import { requireManager } from "@/lib/auth/session";
import { timeAgo } from "@/lib/format/relative-time";
import { listPendingEditRequests } from "@/lib/products/edit-requests";

// `/manage/requests`: product fixes colleagues suggested. Reads the session, so render it inside Suspense.
export async function RequestsContent() {
  const { user } = await requireManager({ next: "/manage/requests" });
  const requests = await listPendingEditRequests(user.storeId);
  const now = new Date();

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Requests</h1>
        <p className="text-base text-muted-foreground">
          Fixes your team suggested. Changes apply only to your store.
        </p>
      </div>
      <EditRequestList
        requests={requests.map((request) => ({
          id: request.id,
          gtin: request.gtin,
          currentName: request.currentName,
          proposedName: request.proposedName,
          note: request.note,
          requestedBy: request.requestedBy,
          requestedAgo: timeAgo(request.createdAt, now),
        }))}
      />
    </>
  );
}

export function RequestsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="flex flex-col gap-2">
        <div className="h-9 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-6 w-72 animate-pulse rounded-md bg-muted" />
      </div>
      <div className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2 px-4 py-3">
            <div className="h-5 w-56 animate-pulse rounded-md bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
            <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
