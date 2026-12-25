import { describe, expect, it } from "vitest";

import { minuteLabel } from "@/lib/format/time-of-day";
import { pullTextMessage, toGsm } from "@/lib/sms/pull-text-message";
import { isSendDue, localMinuteIn, monthStart } from "@/lib/sms/send-time";

const base = {
  greeting: "Good morning",
  personName: "Ranok Raihan",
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
      text: "ShelfWatch: Good morning, Ranok! Your store Main St has 7 items to pull today: Milk, Eggs, Bread +4 more. 3 overdue. https://shelfwatch.app/pulls",
      segments: 1,
    });
  });

  it("leaves out +more and the overdue line when there's nothing to add", () => {
    const { text } = pullTextMessage({ ...base, todayCount: 2, names: ["Milk", "Eggs"], overdueCount: 0 });
    expect(text).toBe("ShelfWatch: Good morning, Ranok! Your store Main St has 2 items to pull today: Milk, Eggs. https://shelfwatch.app/pulls");
  });

  it("says item for one", () => {
    const { text } = pullTextMessage({ ...base, todayCount: 1, names: ["Milk"], overdueCount: 0 });
    expect(text).toContain("has 1 item to pull today: Milk.");
  });

  it("greets by first name, or without one when no letters can be sent", () => {
    const greet = (personName: string) => pullTextMessage({ ...base, personName }).text;
    expect(greet("  Zoë  Smith ")).toContain("Good morning, Zoe! Your");
    expect(greet("Cher")).toContain("Good morning, Cher! Your");
    expect(greet("李 Wei")).toContain("Good morning! Your");
  });

  it("adds the STOP line to the first text", () => {
    expect(pullTextMessage({ ...base, firstText: true }).text).toMatch(/ Reply STOP to opt out\.$/);
  });

  it("always fits one segment, even with long names and a long store name", () => {
    const long = "Organic Extra Virgin Cold Pressed Olive Oil Family Size";
    const result = pullTextMessage({
      ...base,
      greeting: "Good afternoon",
      personName: "Christopheralexander Montgomery",
      storeName: "The Very Long Neighborhood Market Downtown Location",
      names: [long, long, long],
      todayCount: 120,
      overdueCount: 45,
      firstText: true,
    });
    expect(result.segments).toBe(1);
    expect(result.text.length).toBeLessThanOrEqual(160);
    expect(result.text).toContain("120 items to pull today");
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
