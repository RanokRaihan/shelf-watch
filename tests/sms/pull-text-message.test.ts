import { describe, expect, it } from "vitest";

import { minuteLabel } from "@/lib/format/time-of-day";
import { pullTextMessage, toGsm } from "@/lib/sms/pull-text-message";
import { isSendDue, localMinuteIn, monthStart } from "@/lib/sms/send-time";

const base = {
  storeName: "Main St",
  todayCount: 7,
  names: ["Milk", "Eggs", "Bread", "Butter"],
  overdueCount: 3,
  link: "https://shelfwatch.app/pulls",
  firstText: false,
};

describe("pull text message", () => {
  it("names at most 3 and counts the rest", () => {
    expect(pullTextMessage(base)).toEqual({
      text: "ShelfWatch: 7 to pull today at Main St: Milk, Eggs, Bread +4 more. 3 overdue. https://shelfwatch.app/pulls",
      segments: 1,
    });
  });

  it("leaves out +more and the overdue line when there's nothing to add", () => {
    const { text } = pullTextMessage({ ...base, todayCount: 2, names: ["Milk", "Eggs"], overdueCount: 0 });
    expect(text).toBe("ShelfWatch: 2 to pull today at Main St: Milk, Eggs. https://shelfwatch.app/pulls");
  });

  it("says when only overdue items are left", () => {
    const { text } = pullTextMessage({ ...base, todayCount: 0, names: [] });
    expect(text).toBe(
      "ShelfWatch: nothing new today at Main St, but 3 overdue to pull. https://shelfwatch.app/pulls",
    );
  });

  it("adds the STOP line to the first text", () => {
    expect(pullTextMessage({ ...base, firstText: true }).text).toMatch(/ Reply STOP to opt out\.$/);
  });

  it("always fits one segment, even with long names and a long store name", () => {
    const long = "Organic Extra Virgin Cold Pressed Olive Oil Family Size";
    const result = pullTextMessage({
      ...base,
      storeName: "The Very Long Neighborhood Market Downtown Location",
      names: [long, long, long],
      todayCount: 120,
      overdueCount: 45,
      firstText: true,
    });
    expect(result.segments).toBe(1);
    expect(result.text.length).toBeLessThanOrEqual(160);
    expect(result.text).toContain("120 to pull today");
    expect(result.text).toContain("45 overdue");
  });

  it("keeps only GSM characters", () => {
    expect(toGsm("Café “Crème” — 2½ lb 🍞 [new]")).toBe('Cafe "Creme" - 21/2 lb (new)');
    expect(pullTextMessage({ ...base, names: ["🍞🍞", "Jalapeño"] }).text).toContain(": Jalapeno +6 more.");
  });
});

describe("send time", () => {
  it("is due from the set minute for 3 hours", () => {
    expect(isSendDue(450, 449)).toBe(false);
    expect(isSendDue(450, 450)).toBe(true);
    expect(isSendDue(450, 629)).toBe(true);
    expect(isSendDue(450, 630)).toBe(false);
  });

  it("reads the store's local time", () => {
    const now = new Date("2026-12-22T12:30:00Z");
    expect(localMinuteIn("America/New_York", now)).toBe(7 * 60 + 30);
    expect(localMinuteIn("America/Los_Angeles", now)).toBe(4 * 60 + 30);
  });

  it("counts the month from the 1st, UTC", () => {
    expect(monthStart(new Date("2026-12-22T12:30:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("labels times", () => {
    expect(minuteLabel(0)).toBe("12:00 AM");
    expect(minuteLabel(450)).toBe("7:30 AM");
    expect(minuteLabel(12 * 60)).toBe("12:00 PM");
    expect(minuteLabel(23 * 60 + 45)).toBe("11:45 PM");
  });
});
