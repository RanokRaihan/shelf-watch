import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { getActivity } from "@/lib/overview/overview-stats";
import { addDays, dayToDbDate, todayIn } from "@/lib/pulls/pull-dates";
import {
  createPullItem,
  deletePullItem,
  listPendingPullItems,
  markPullItem,
  undoPullItem,
  type PullItemActor,
} from "@/lib/pulls/pull-items";
import { markPullItemSchema, pullQuantityFormSchema } from "@/lib/validations/pulls.validation";

describe("pull quantity", () => {
  it.each(["", " ", "0", "1.5", "-1", "abc", "1e3", "10000"])("rejects %j", (quantity) => {
    expect(pullQuantityFormSchema.safeParse({ quantity }).success).toBe(false);
  });

  it.each(["1", " 12 ", "9999"])("accepts %j", (quantity) => {
    expect(pullQuantityFormSchema.safeParse({ quantity }).success).toBe(true);
  });

  it("is required for PULLED only", () => {
    expect(markPullItemSchema.safeParse({ id: "a", status: "PULLED" }).success).toBe(false);
    expect(markPullItemSchema.safeParse({ id: "a", status: "PULLED", quantity: 0 }).success).toBe(false);
    expect(markPullItemSchema.safeParse({ id: "a", status: "PULLED", quantity: 3 }).success).toBe(true);
    expect(markPullItemSchema.safeParse({ id: "a", status: "SKIPPED" }).success).toBe(true);
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("pull items (database)", () => {
  const GTIN = "09999999999986";
  const TIMEZONE = "America/New_York";
  const today = todayIn(TIMEZONE);
  let actor: PullItemActor;

  async function clean() {
    await db.pullEvent.deleteMany({ where: { pullItem: { gtin: GTIN } } });
    await db.pullItem.deleteMany({ where: { gtin: GTIN } });
    await db.storeProduct.deleteMany({ where: { gtin: GTIN } });
    await db.product.deleteMany({ where: { gtin: GTIN } });
    if (!actor) return;
    await db.user.deleteMany({ where: { storeId: actor.storeId } });
    await db.store.deleteMany({ where: { id: actor.storeId } });
  }

  async function add(pullDate = addDays(today, 1)) {
    const input = { gtin: GTIN, expiryDate: "", pullDate, aisle: "", section: "", shelf: "" };
    await createPullItem(actor, input);
    return db.pullItem.findFirstOrThrow({
      where: { gtin: GTIN, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    });
  }

  // New items can't be due today, so the date is moved after saving.
  async function addDueToday() {
    const { id } = await add();
    return db.pullItem.update({ where: { id }, data: { pullDate: dayToDbDate(today) } });
  }

  const read = (id: string) =>
    db.pullItem.findUniqueOrThrow({
      where: { id },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });

  beforeEach(async () => {
    await clean();
    const store = await db.store.create({
      data: {
        name: "Pull items test store",
        users: {
          create: {
            name: "Tester",
            username: "pull_items_tester",
            phone: "+12155550199",
            pinHash: "x",
            status: "ACTIVE",
          },
        },
      },
      include: { users: true },
    });
    actor = { storeId: store.id, userId: store.users[0].id, timezone: TIMEZONE };
    await db.product.create({
      data: {
        gtin: GTIN,
        barcodeFormat: "EAN_13",
        barcodeValue: GTIN.slice(1),
        lookupStatus: "FOUND",
        lookedUpAt: new Date(),
        name: "Test product",
        storeProducts: { create: { storeId: store.id } },
      },
    });
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("refuses a pull date of today", async () => {
    await expect(add(today)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await db.pullItem.count({ where: { gtin: GTIN } })).toBe(0);
  });

  it("saves the quantity and clears it on undo", async () => {
    const { id } = await addDueToday();
    await markPullItem(actor, id, { status: "PULLED", quantity: 7 });
    expect(await read(id)).toMatchObject({ status: "PULLED", pulledQuantity: 7 });
    await undoPullItem(actor, id);
    expect(await read(id)).toMatchObject({ status: "PENDING", pulledQuantity: null, pulledAt: null });
  });

  it("deletes an upcoming item, then restores it", async () => {
    const { id } = await add(addDays(today, 3));
    await deletePullItem(actor, id);
    const deleted = await read(id);
    expect(deleted.status).toBe("DELETED");
    expect(deleted.events.at(-1)).toMatchObject({ action: "DELETED", userId: actor.userId });
    expect(await listPendingPullItems(actor.storeId, GTIN)).toEqual([]);
    await expect(deletePullItem(actor, id)).rejects.toMatchObject({ code: "CONFLICT" });

    await undoPullItem(actor, id);
    expect(await listPendingPullItems(actor.storeId, GTIN)).toHaveLength(1);
    await expect(undoPullItem(actor, id)).rejects.toThrow("already back on the list");
  });

  it("refuses an undo that would duplicate a pending item", async () => {
    const first = await add();
    await deletePullItem(actor, first.id);
    await add();
    await expect(undoPullItem(actor, first.id)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await read(first.id)).status).toBe("DELETED");
    await expect(add()).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("never touches another store's item", async () => {
    const { id } = await add();
    const stranger = { ...actor, storeId: "other-store" };
    await expect(deletePullItem(stranger, id)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(undoPullItem(stranger, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await read(id)).status).toBe("PENDING");
  });

  it("sums units and leaves deleted items out of the Overview", async () => {
    const pulled = await addDueToday();
    await markPullItem(actor, pulled.id, { status: "PULLED", quantity: 7 });
    const second = await addDueToday();
    await markPullItem(actor, second.id, { status: "PULLED", quantity: 5 });
    const skipped = await addDueToday();
    await markPullItem(actor, skipped.id, { status: "SKIPPED" });
    const deleted = await add();
    await deletePullItem(actor, deleted.id);

    const { totals } = await getActivity(actor.storeId, TIMEZONE, 7);
    expect(totals).toEqual({ added: 3, pulled: 2, skipped: 1, units: 12 });
  });
});
