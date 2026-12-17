export function emptyToNull(value: string): string | null {
  return value === "" ? null : value;
}
