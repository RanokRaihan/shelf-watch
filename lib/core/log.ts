const SLOW_MS = 1_000;
const STACK_LINES = 5;

/** Hides anything in a log message that could be personal or secret. */
export function maskText(text: string): string {
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
    .replace(/[^\s"'<>(),:;=]+@[^\s"'<>(),:;=]+/g, "[email]")
    .replace(/\+?\(?\d(?:[\s().-]{0,2}\d){5,}/g, "[number]")
    .replace(/\b(?=[\w-]*\d)[\w-]{20,}/g, "[token]");
}

/** An error's name, code and masked message. Prisma validation errors print the query's values, so only their name is kept. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return maskText(String(error));
  const code = "code" in error && typeof error.code === "string" ? ` ${error.code}` : "";
  const name = `${error.name}${code}`;
  return error.name === "PrismaClientValidationError" ? name : `${name}: ${maskText(error.message)}`;
}

function stackOf(error: unknown): string {
  if (!(error instanceof Error) || !error.stack) return "";
  const frames = error.stack.split("\n").filter((line) => /^\s+at /.test(line));
  return frames.slice(0, STACK_LINES).map((line) => `\n${line}`).join("");
}

/** The only way `lib/` logs an error: raw errors can hold phone numbers, emails and codes. */
export function logError(step: string, error: unknown): void {
  console.error(`${step}: ${describeError(error)}${stackOf(error)}`);
}

export function logSlow(step: string, ms: number): void {
  if (ms >= SLOW_MS) console.warn(`${step} was slow: ${Math.round(ms)} ms`);
}
