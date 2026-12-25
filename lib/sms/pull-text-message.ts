// Builds the daily pull text. Pure. Kept to one 160-character GSM-7 segment when it can be.

import { firstName } from "@/lib/format/text";

const SINGLE_SEGMENT = 160;
const MULTI_SEGMENT = 153;
const MAX_STORE_NAME = 30;
const SHORT_STORE_NAME = 12;
const MAX_FIRST_NAME = 15;
const NAME_LENGTHS = [24, 18, 12];
const STOP_LINE = " Reply STOP to opt out.";

const REPLACEMENTS: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201B": "'", "`": "'", "\u00B4": "'",
  "\u201C": '"', "\u201D": '"', "\u201E": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\u2026": "...", "\u00A0": " ", "\u2044": "/", "[": "(", "{": "(", "]": ")", "}": ")",
};

// GSM-7 characters that count as one, minus the accented ones (accents are stripped first).
const GSM_SAFE = /[A-Za-z0-9 !"#%&'()*+,\-./:;<=>?@_$]/;

/** Swaps or drops anything that would force UCS-2 or a two-character GSM escape. */
export function toGsm(text: string): string {
  let out = "";
  for (const char of text.normalize("NFKD").replace(/\p{M}/gu, "")) {
    const swapped = REPLACEMENTS[char] ?? char;
    for (const c of swapped) if (GSM_SAFE.test(c)) out += c;
  }
  return out.replace(/\s+/g, " ").trim();
}

export function segmentCount(text: string): number {
  return text.length <= SINGLE_SEGMENT ? 1 : Math.ceil(text.length / MULTI_SEGMENT);
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max).trimEnd();
}

export type PullTextInput = {
  // Like "Good morning".
  greeting: string;
  // Full name; the text uses the first word.
  personName: string;
  storeName: string;
  // At least 1: nothing goes out for overdue items alone.
  todayCount: number;
  // Today's item names in list order; only the first 3 are used.
  names: string[];
  overdueCount: number;
  link: string;
  firstText: boolean;
};

export type PullText = { text: string; segments: number };

function build(input: PullTextInput, person: string, store: string, names: string[]): string {
  const hello = `${input.greeting}${person ? `, ${person}` : ""}!`;
  const more = input.todayCount - names.length;
  const list =
    names.length === 0
      ? ""
      : `: ${names.join(", ")}${more > 0 ? ` +${more} more` : ""}`;
  const items = input.todayCount === 1 ? "item" : "items";
  const overdue = input.overdueCount > 0 ? ` ${input.overdueCount} overdue.` : "";
  const stop = input.firstText ? STOP_LINE : "";
  return `ShelfWatch: ${hello} Your store${store ? ` ${store}` : ""} has ${input.todayCount} ${items} to pull today${list}.${overdue} ${input.link}${stop}`;
}

/** The text and its segment count. To fit, it shortens item names, drops them, cuts the store name, then drops the person's name. */
export function pullTextMessage(input: PullTextInput): PullText {
  const person = clip(toGsm(firstName(input.personName)), MAX_FIRST_NAME);
  const store = clip(toGsm(input.storeName), MAX_STORE_NAME);
  const cleaned = input.names
    .slice(0, 3)
    .map(toGsm)
    .filter((name) => name.length > 0);

  for (let count = cleaned.length; count >= 0; count--) {
    for (const max of NAME_LENGTHS) {
      const names = cleaned.slice(0, count).map((name) => clip(name, max));
      const text = build(input, person, store, names);
      if (text.length <= SINGLE_SEGMENT) return { text, segments: 1 };
    }
  }
  const shortStore = clip(store, SHORT_STORE_NAME);
  const withPerson = build(input, person, shortStore, []);
  if (withPerson.length <= SINGLE_SEGMENT) return { text: withPerson, segments: 1 };
  const text = build(input, "", shortStore, []);
  return { text, segments: segmentCount(text) };
}
