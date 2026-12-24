// Builds the daily pull text. Pure. Kept to one 160-character GSM-7 segment when it can be.

const SINGLE_SEGMENT = 160;
const MULTI_SEGMENT = 153;
const MAX_STORE_NAME = 30;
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
  storeName: string;
  todayCount: number;
  // Today's item names in list order; only the first 3 are used.
  names: string[];
  overdueCount: number;
  link: string;
  firstText: boolean;
};

export type PullText = { text: string; segments: number };

function build(input: PullTextInput, store: string, names: string[]): string {
  const stop = input.firstText ? STOP_LINE : "";
  if (input.todayCount === 0) {
    return `ShelfWatch: nothing new today at ${store}, but ${input.overdueCount} overdue to pull. ${input.link}${stop}`;
  }
  const more = input.todayCount - names.length;
  const list =
    names.length === 0
      ? ""
      : `: ${names.join(", ")}${more > 0 ? ` +${more} more` : ""}`;
  const overdue = input.overdueCount > 0 ? ` ${input.overdueCount} overdue.` : "";
  return `ShelfWatch: ${input.todayCount} to pull today at ${store}${list}.${overdue} ${input.link}${stop}`;
}

/** The text and its segment count. Shortens names, then drops them, then the store name, to fit. */
export function pullTextMessage(input: PullTextInput): PullText {
  const store = clip(toGsm(input.storeName), MAX_STORE_NAME) || "your store";
  const cleaned = input.names
    .slice(0, 3)
    .map(toGsm)
    .filter((name) => name.length > 0);

  for (let count = cleaned.length; count >= 0; count--) {
    for (const max of NAME_LENGTHS) {
      const text = build(input, store, cleaned.slice(0, count).map((name) => clip(name, max)));
      if (text.length <= SINGLE_SEGMENT) return { text, segments: 1 };
    }
  }
  const text = build(input, clip(store, 12), []);
  return { text, segments: segmentCount(text) };
}
