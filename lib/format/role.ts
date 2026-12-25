import type { Role } from "@/app/generated/prisma/client";

const labels: Record<Role, string> = {
  MANAGER: "Manager",
  MODERATOR: "Moderator",
  ASSOCIATE: "Associate",
};

const nouns: Record<Role, string> = {
  MANAGER: "a manager",
  MODERATOR: "a moderator",
  ASSOCIATE: "an associate",
};

export function roleLabel(role: Role): string {
  return labels[role];
}

/** With its article, for sentences: "a manager", "an associate". */
export function roleNoun(role: Role): string {
  return nouns[role];
}
