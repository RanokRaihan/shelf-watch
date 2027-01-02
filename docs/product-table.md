# Products: why two tables

ShelfWatch stores products in two tables, `Product` and `StoreProduct`. This doc explains why, what each column is for, and every place the app reads or writes them today. The short decision log is in `docs/decisions.md`. This is the long version.

## The short answer

A barcode names the same item in every store. A can of soup with UPC `012345678905` is the same can in store A and store B, so what a product database (Open Food Facts, openFDA, …) says about it is the same for both. Where the can sits, what the store calls it, its SKU and how early it gets pulled are different in each store.

So the data is split:

- `Product`: one row per barcode (GTIN), shared by every store. It holds only facts about the item itself, and only what the server got from a provider.
- `StoreProduct`: one row per store and barcode. It holds that store's own view of the item: its name override, item number, location and lead days.

## Why not one table

Three reasons, in order of how much they matter.

1. **One store must not change what another store sees.** Signup is open: anyone can create a store. If the name lived on a shared row and stores could write it, a throwaway store could rename popular items for everyone. That was audit finding A1 (`docs/audit/2026-11-17.md`), rated High, and it's why the current rules exist. Now a person's typing only ever goes to their own `StoreProduct`.
2. **Location and settings are per store anyway.** Aisle 4 in one store is aisle 12 in another. Lead days, SKUs and category names are each store's choice. Putting them on a shared row makes no sense, and copying the item facts into every store's row would duplicate them.
3. **One lookup per barcode.** The first store to scan an item pays for the provider lookup and the answer is saved on `Product`. Every later store reads it from our database with no API call. That keeps us inside the providers' free limits, and it's why a known barcode is fast. The only repeat lookups are the periodic re-checks of `NOT_FOUND` and `FAILED` rows (see "Re-lookup" below).

## `Product` (shared)

Key: `gtin`, a 14-digit string, zero-padded.

- `gtin`: the item's identity. UPC-A (12 digits), EAN-13 (13), EAN-8 (8) and UPC-E (8, expanded to its UPC-A first) are all padded to 14, so the UPC-A and EAN-13 prints of one item, and its UPC-E short code, land on the same row and need one lookup. Built by `parseBarcode()` in `lib/barcode/gtin.ts`, which also checks the GS1 check digit.
- `barcodeFormat` and `barcodeValue`: the barcode as printed on the first item scanned, check digit included (not the scanner's raw output, see `parseScannedBarcode()`). Rows saved before 2026-12-26 may hold a UPC-A as an EAN-13 with a leading 0. The pull list card redraws the real barcode from these with `bwip-js`, so the printed card can be scanned at the shelf. They're from the first scan only; a later scan of a different print of the same item doesn't change them.
- `name`, `brand`, `size`, `imageUrl`: what the provider said. Empty strings from the provider are saved as `null`. `imageUrl` is a link to the provider's image, not a copy, and only hosts in `PRODUCT_IMAGE_HOSTS` (`lib/products/image-hosts.ts`) are kept: the `images.` and `static.` hosts of Open Food, Beauty, Pet Food and Products Facts. openFDA and USDA have no images, and UPCitemdb's merchant image links are dropped.
- `category`: in the schema, read by the pull list as a fallback, but nothing writes it yet. No provider is asked for it. Always `null` today.
- `lookupStatus`: how the row came to exist.
  - `FOUND`: a provider knew the item. `name`, `brand`, `size` and `imageUrl` are the provider's (any may still be null).
  - `NOT_FOUND`: every provider that ran answered and none knew it. All text fields are null. The row exists because `PullItem.product` is a required relation, so even an unknown code needs a `Product`.
  - `FAILED`: the lookup broke (a provider errored, timed out or was capped, and none found it) and a person typed the details on the manual form. `brand` and `size` are what they typed; `name` is null.
- `source`: which provider answered, set only with `FOUND`: `OPENFDA`, `OPEN_FOOD_FACTS`, `OPEN_BEAUTY_FACTS`, `OPEN_PET_FOOD_FACTS`, `OPEN_PRODUCTS_FACTS` (picked from the universal endpoint's `product_type`), `USDA_FDC` or `UPCITEMDB`.
- `sourceData`: meant for the raw API response. Always `null` today.
- `lookedUpAt`: when the providers were last asked. Set on creation, and again on every re-lookup that gets an answer (found or not found).
- `createdAt`, `updatedAt`: timestamps.

Rule: only the server changes a `Product` row, only with provider data, and only to turn `NOT_FOUND` or `FAILED` into `FOUND` (or to bump `lookedUpAt` when providers still don't know it). A `FOUND` row is never changed. What a person types never reaches it. Creation is `upsert` with `update: {}`; the only update is `relookUpProduct()` in `lib/products/relookup.ts`.

## Providers

`lookUpExternalProduct()` (`lib/products/lookup/lookup-external-product.ts`) asks each provider in order, and the first one that knows the GTIN wins:

1. **openFDA NDC directory** (`openfda.ts`). Only for GTINs starting `003` (a UPC that carries an NDC: OTC drugs). Matches `openfda.upc` (13 digits). Name is `brand_name`, brand is `labeler_name`, size is the inner quantity of the package whose NDC matches the UPC. Uses `OPENFDA_API_KEY` when set.
2. **Open Food Facts universal endpoint** (`open-food-facts.ts`, `product_type=all`). One call covers Open Food, Beauty, Pet Food and Products Facts. No key.
3. **USDA FoodData Central**, branded foods (`usda-fdc.ts`). Searches `gtinUpc` in its 12, 13 and 14-digit forms and accepts only an exact match. Skipped when `USDA_FDC_API_KEY` isn't set (a warning is logged once at startup by `instrumentation.ts`); never falls back to `DEMO_KEY`.
4. **UPCitemdb free trial** (`upcitemdb.ts`). No key, about 100 lookups a day.

Every answer goes through the same cleanup (`cleanProduct()`): trimmed, clipped to our form limits, a digits-only name dropped, images kept only from `PRODUCT_IMAGE_HOSTS`, and empty strings saved as `null`.

Limits are config constants in `lib/products/lookup/lookup-config.ts`:

- **Time:** the whole chain has an 8 s budget (`CHAIN_BUDGET_MS`), and each provider at most 4 s of it (`PROVIDER_TIMEOUT_MS`). A provider that times out or errors is skipped and the chain moves on; once the budget is gone the rest are skipped as failures.
- **Caps per provider** (`providerCaps()`), counted in `RateLimit` under `lookup:provider:<SOURCE>:<windowMs>`, shared by every store and the re-check script. Hitting one skips only that provider.
  - openFDA: 200 a minute, plus 900 a day without a key or 100,000 a day with one (free: 240/min, 1,000/day per IP or 120,000/day per key).
  - Open Food Facts: 80 a minute (free: about 100 product reads a minute).
  - USDA: 900 an hour (free key: 1,000 an hour).
  - UPCitemdb: 5 a minute and 95 a day (free trial: 6 a minute burst, 100 a day).

Result:

- Any provider finds it: **found**.
- Every provider that ran said not found: **not found**. Providers skipped by `appliesTo` (openFDA on a non-`003` GTIN) or for a missing key don't count.
- Any provider errored, timed out or was capped, and none found it: **failed**. Nothing is saved and the client gets `lookup-failed`.

Env vars (see `.env.example`):

- `OPENFDA_API_KEY` (optional): raises openFDA's daily quota.
- `USDA_FDC_API_KEY` (optional): without it USDA is skipped.

## Re-lookup

A `NOT_FOUND` or `FAILED` row is asked about again once `lookedUpAt` is older than `RELOOKUP_AFTER_DAYS` (30), by `relookUpProduct()`:

- **Found:** the row becomes `FOUND` with the provider's name, brand, size, image and `source`, replacing any brand and size typed on a `FAILED` row. `lookedUpAt` is set. `barcodeFormat` and `barcodeValue` stay.
- **No provider knows it:** only `lookedUpAt` is bumped, so it waits another period.
- **Lookup failed:** nothing is written.

Both writes are an `updateMany` whose `where` requires the row to still be `NOT_FOUND` or `FAILED` with the `lookedUpAt` that was read. Of two scans racing on the same row, exactly one writes and the other reads back the winner's row; a `FOUND` row never matches.

`StoreProduct` isn't touched. A store that typed its own name keeps it; a store with a null `StoreProduct.name` now shows the provider name.

`npm run products:relookup` (`scripts/relookup-products.ts`) re-checks every `NOT_FOUND` and `FAILED` row once, ignoring the 30 days. It goes in GTIN order, one row a second, waits out caps of an hour or less, and on a daily cap stops and prints a resume command (`--before=<run start> --after=<last gtin>`). It shares the caps with live scans, so a long run can use up the day's UPCitemdb budget.

## `StoreProduct` (per store)

Key: `id` (cuid), unique on `(storeId, gtin)`. `gtin` is a foreign key to `Product`, so a `StoreProduct` can't exist without its `Product`.

- `name`: the store's own name. It overrides `Product.name`. It's saved only when it differs from the shared name (`storeNameFor()`), and is `null` otherwise. That way the store "follows" the shared name unless it chose its own.
- `itemNumber`: the store's SKU. Set by managers and moderators on the edit page. Searchable on the product list.
- `categoryName`: in the schema, read by the pull list (it wins over `Product.category`), but nothing writes it yet.
- `aisle`, `section`, `shelf`: where the item sits in this store. Written every time a pull item is saved, and by managers and moderators on the edit page.
- `leadDays`: how many days before expiry this store pulls the item. Overrides `Store.defaultLeadDays`. Used to preselect the offset on the date form (7, 14, 30/31 and 60/61 match an offset; anything else preselects nothing). Set by managers and moderators.
- `lastScannedAt`: set on every scan that finds the product and on every product form save. Orders the manager product list.
- `createdAt`, `updatedAt`: timestamps.

A `StoreProduct` is what makes a product "this store's product". Pull items, the manager product list, edit requests and the Overview gap counts all start from it.

## The name rule

Everywhere a name is shown, it's resolved the same way, by `productDisplayName()` in `lib/products/products.ts`:

`StoreProduct.name` → `Product.name` → "Unnamed product"

One exception: pull items keep their own copy (next section).

## `PullItem.productName` (a snapshot)

`PullItem` points at `Product` by `gtin` (not at `StoreProduct`) and stores `productName`, the resolved name at the time it was saved. Reasons:

- A pulled or skipped item keeps the name it had when it was handled, so history and the Overview's "most pulled" list don't change when someone renames the product later.
- Pending items should show the current name, so every rename (the product form's first name, an edit, an approved request) also runs `renamePendingPullItems()`, which updates `productName` on that store's `PENDING` items for that GTIN, in the same transaction.

The pull list reads `productName` first and falls back to the shared `Product.name`. Brand, size, image and barcode come from `Product`; location, item number and category come from the store's `StoreProduct` (fetched in a second query and matched by GTIN).

## How each flow uses the tables

The store is always taken from the session, never from the client, in every action below. Every `lib/` query filters by that `storeId`, so a GTIN or request id from another store behaves as if it doesn't exist.

### 1. Scanning a barcode (`lookUpBarcodeAction` → `lookUpStoreProduct`)

1. The barcode is parsed into `{ gtin, barcodeFormat, barcodeValue }`. A bad length or check digit is refused before any query.
2. Per-store rate limit (`lookup:store:<storeId>`).
3. Look for the `Product` by GTIN.
   - Found and `FOUND`, or `NOT_FOUND`/`FAILED` looked up in the last 30 days: use it. No provider call.
   - Found, `NOT_FOUND` or `FAILED`, and older than 30 days: re-lookup first (see "Re-lookup"). If that fails, the existing row is used as is.
   - Not found: ask the providers (`lookUpExternalProduct`, see "Providers").
     - Provider found it: a `Product` row is saved as `FOUND` with the cleaned text and `source`.
     - No provider knew it: a `Product` row is saved as `NOT_FOUND` with no text.
     - The lookup failed: nothing is saved, so the next scan tries again. The client gets `lookup-failed` and shows manual entry.
4. Look for this store's `StoreProduct`. The name is `StoreProduct.name ?? Product.name`.
   - The store has a `StoreProduct` and a name: **known**. `lastScannedAt` is set, and the client gets the details (name, brand, size, image, location, `leadDays ?? Store.defaultLeadDays`) plus the item's pending pull items. The date form opens.
   - Otherwise: **needs details**. The product form opens, prefilled from `Product` (`origin` is `provider` for `FOUND`, `unknown` otherwise).

Even when the shared `Product` has a good name, a store's first scan of it always opens the product form. The colleague confirms the name once for their store. So a second store never silently inherits a blank or wrong name.

### 2. The product form (`createProductAction` → `saveStoreProduct`)

The client sends only the barcode, its format, and the typed name, brand and size. It can't send `lookupStatus`, `source` or an image; the server decides those. In one transaction:

1. Per-store rate limit (`product-save:store:<storeId>`).
2. Upsert the `Product` with `update: {}`:
   - It already exists (the normal case, after a found or not-found lookup): nothing changes. The typed brand and size are ignored. In the form they're read-only.
   - It doesn't exist (manual entry after a failed lookup): it's created as `FAILED` with the typed brand and size and no name.
3. Work out the store name: `null` if the typed name equals `Product.name`, otherwise the typed name.
4. Rename this store's pending pull items for the GTIN to the typed name.
5. Upsert the `StoreProduct` with that name and `lastScannedAt`.

### 3. Saving a pull date (`createPullItemAction` → `createPullItem`)

1. The dates are validated again on the server against the store's today.
2. The store's `StoreProduct` must exist ("Scan it again" otherwise).
3. The `StoreProduct` row is locked (`SELECT … FOR UPDATE`) so two phones can't both pass the duplicate check.
4. An exact pending duplicate (same GTIN, expiry and pull date) is refused.
5. The `PullItem` is created with the resolved `productName` snapshot and a `PullEvent` CREATED.
6. The location typed on the date form is written back to `StoreProduct.aisle/section/shelf`. Blank fields are saved as `null`, so clearing a location field on the form clears it on the product.

### 4. The pull lists (`listPullItems`)

Covered under `PullItem.productName` above: name from the snapshot, item facts from `Product`, store facts from `StoreProduct`. The image is checked against the allowed hosts again before `next/image` gets it.

### 5. Product edit (`/manage/products/[gtin]`, `updateStoreProductAction` → `updateStoreProduct`)

Managers and moderators only (`requirePermission("products.edit")`). Edits only `StoreProduct`: name (with the same "save only if different" rule), item number, aisle, section, shelf and lead days. Brand, size and image are shown but can't be edited, because they're on the shared `Product`. Pending pull items are renamed in the same transaction. With `requestId` (opened from a request), that pending request is marked `APPROVED` too.

### 6. Edit suggestions (`ProductEditRequest`)

Associates can't edit products. Anyone in the store can use `/products/[gtin]/suggest` to send a suggested name and/or a note (`createEditRequest`):

- The store must have a `StoreProduct` for the GTIN.
- A suggestion equal to the current name with no note is refused.
- One pending suggestion per person and product; a new one replaces the old one (and resets its time).
- Rate limited per user.

Only managers and moderators handle them, at `/manage/products/requests`:

- **Approve** (`approveEditRequest`): only for requests with a proposed name. A conditional update marks it `APPROVED`, so two people can't both approve it. Then it sets `StoreProduct.name` (same rule) and renames pending pull items.
- **Edit**: opens the edit page with the suggestion prefilled; saving approves it (flow 5).
- **Dismiss** (`dismissEditRequest`): marks it `DISMISSED`; the product doesn't change.

`ProductEditRequest` also points at `Product` by GTIN, and reads the store's name through `product.storeProducts` filtered by `storeId`.

### 7. Manager product list (`/manage/products`, `listStoreProducts`)

Lists this store's `StoreProduct` rows, newest `lastScannedAt` first, 50 at a time. Search (`?q=`) matches the store name, item number, shared name, shared brand and barcode digits. Filters:

- `no-location`: aisle, section and shelf are all null.
- `no-name`: both `StoreProduct.name` and `Product.name` are null.

### 8. Overview (`/manage`)

The product gaps section counts the store's `StoreProduct` rows in total, with no location, and with no name, using the same conditions as the list filters.

## Who writes what

- `Product`: only the server. Created once per GTIN in `saveLookedUpProduct()` (provider answer) or `saveStoreProduct()` (manual entry after a failed lookup, `upsert` with `update: {}`). Updated only by `relookUpProduct()`, only from `NOT_FOUND`/`FAILED`, only with provider data. No code deletes it.
- `StoreProduct`: the product form (name only while the product has none, `lastScannedAt`), a known scan (`lastScannedAt`), a pull date save (location), the edit page (name, item number, location, lead days), and approving a request (name). No code deletes it.
- `PullItem.productName`: set at creation, updated on pending items by every rename.

## Known gaps and limits

- **`FOUND` rows are never refreshed.** Once a provider knows an item, a later fix on the provider's side never reaches us. Only `NOT_FOUND` and `FAILED` rows are looked up again.
- **Re-lookup is slow by design.** A `NOT_FOUND` or `FAILED` row is re-checked at most once every 30 days, and only when someone scans it (or by the one-off script). Stores still work in between, since each store types its own name.
- **Audit A14 (open, skipped by Ranok on 2026-11-22), partly covered.** `saveStoreProduct` creates a `FAILED` `Product` with typed brand and size without checking that a lookup actually failed. A script could call `createProductAction` for popular GTINs nobody has scanned yet, and every store would see fake brands and sizes. Now that fake row is replaced once it's 30 days old and any provider knows the item, but until then (and forever, for items no provider knows) the fake brand and size stay. The per-store save limit slows this but doesn't stop it. Suggested fixes are in the audit.
- **Brand and size can't be changed per store.** They live only on `Product`, and `StoreProduct` has no override columns for them.
- **Unused columns.** `Product.category` and `StoreProduct.categoryName` are read by the pull list but never written. `Product.sourceData` is neither read nor written.
- **`no-name` is near zero today.** The product form requires a name, so a `StoreProduct` with no resolvable name can only come from data saved before these rules.
- **`barcodeValue` is the first print scanned.** If a store's shelf has a different print of the same item (say, EAN-13 instead of UPC-A), the card still shows the first one. Both scan to the same GTIN.
- **No deletes.** Neither table has a delete path, and both are referenced by `PullItem` with `ON DELETE RESTRICT`.
