// Hosts product images may come from. `next.config.ts` allows the same list for `next/image`.
// Only the Open Facts databases; merchant hosts (UPCitemdb) are dropped.
export const PRODUCT_IMAGE_HOSTS = [
  "images.openfoodfacts.org",
  "static.openfoodfacts.org",
  "images.openbeautyfacts.org",
  "static.openbeautyfacts.org",
  "images.openpetfoodfacts.org",
  "static.openpetfoodfacts.org",
  "images.openproductsfacts.org",
  "static.openproductsfacts.org",
];

export function isAllowedImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && PRODUCT_IMAGE_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}
