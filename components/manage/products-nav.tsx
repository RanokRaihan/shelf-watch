import { Suspense } from "react";

import { ProductsTabLinks, ProductsTabs } from "@/components/manage/products-tabs";
import { getSession, hasManagerAccess } from "@/lib/auth/session";
import { countPendingEditRequests } from "@/lib/products/edit-requests";

// Reads the session without guarding (pages guard themselves); no count without manager access.
async function ProductsTabsWithCount() {
  const auth = await getSession();
  const requests =
    auth && hasManagerAccess(auth) ? await countPendingEditRequests(auth.user.storeId) : 0;
  return <ProductsTabs requests={requests} />;
}

// Sub-tabs under Products: the store's list and colleagues' suggested fixes.
export function ProductsNav() {
  return (
    <div className="border-b">
      <Suspense fallback={<ProductsTabLinks pathname={null} />}>
        <ProductsTabsWithCount />
      </Suspense>
    </div>
  );
}
