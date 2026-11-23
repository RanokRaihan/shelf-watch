import { ProductsNav } from "@/components/manage/products-nav";

// Title and sub-tabs for the product list and requests; not the edit page. Auth is checked in each page.
export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Products</h1>
      <div className="flex flex-col gap-6">
        <ProductsNav />
        {children}
      </div>
    </>
  );
}
