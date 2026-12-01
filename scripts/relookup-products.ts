import "dotenv/config";

import { parseArgs } from "node:util";

import type { ProductSource } from "@/app/generated/prisma/client";
import { isOverRateLimit } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import { providerCapKey, providerCaps } from "@/lib/products/lookup/lookup-config";
import { relookUpProduct } from "@/lib/products/relookup";

// One-off: re-checks every NOT_FOUND and FAILED Product; resume with the printed command.

const PAGE_SIZE = 50;
const PAUSE_MS = 1000;
const MAX_WAIT_MS = 60 * 60 * 1000;

const { values } = parseArgs({
  options: { before: { type: "string" }, after: { type: "string" } },
});
const before = values.before ? new Date(values.before) : new Date();
if (Number.isNaN(before.getTime())) throw new Error("--before must be an ISO date");
let after = values.after ?? "";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// How long until every capped provider has room again.
async function waitForCaps(sources: ProductSource[]): Promise<number> {
  let wait = 0;
  const now = Date.now();
  for (const source of sources) {
    for (const rule of providerCaps(source)) {
      if (await isOverRateLimit(providerCapKey(source, rule), rule)) {
        wait = Math.max(wait, rule.windowMs - (now % rule.windowMs) + 1000);
      }
    }
  }
  return wait;
}

function resumeCommand(): string {
  return `npm run products:relookup -- --before=${before.toISOString()} --after=${after}`;
}

async function main() {
  const counts = { upgraded: 0, stillUnknown: 0, failed: 0, skipped: 0 };
  console.log(`Re-checking NOT_FOUND and FAILED rows looked up before ${before.toISOString()}`);

  for (;;) {
    const rows = await db.product.findMany({
      where: { lookupStatus: { in: ["NOT_FOUND", "FAILED"] }, lookedUpAt: { lt: before }, gtin: { gt: after } },
      orderBy: { gtin: "asc" },
      take: PAGE_SIZE,
      select: { gtin: true, lookupStatus: true, lookedUpAt: true },
    });
    if (rows.length === 0) break;

    for (let i = 0; i < rows.length; ) {
      const row = rows[i];
      const result = await relookUpProduct(row);

      const capped = result.lookup?.kind === "failed"
        ? result.lookup.failures.filter((f) => f.reason === "capped").map((f) => f.source)
        : [];
      if (capped.length > 0) {
        const wait = await waitForCaps(capped);
        if (wait > MAX_WAIT_MS) {
          console.log(`Daily cap reached (${capped.join(", ")}). Resume later with:\n  ${resumeCommand()}`);
          console.log(counts);
          return;
        }
        console.log(`Cap reached (${capped.join(", ")}), waiting ${Math.ceil(wait / 1000)} s`);
        await sleep(Math.max(wait, PAUSE_MS));
        continue;
      }

      if (result.outcome === "upgraded") counts.upgraded++;
      else if (result.outcome === "still-unknown") counts.stillUnknown++;
      else if (result.outcome === "failed") counts.failed++;
      else counts.skipped++;
      console.log(`${row.gtin} ${result.outcome}`);
      after = row.gtin;
      i++;
      await sleep(PAUSE_MS);
    }
  }

  console.log("Done.", counts);
}

main()
  .catch((error) => {
    console.error(error);
    console.error(`Stopped. Resume with:\n  ${resumeCommand()}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
