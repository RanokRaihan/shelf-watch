export function emptyToNull(value: string): string | null {
  return value === "" ? null : value;
}

/** The first word of a full name. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0];
}
