/**
 * Parent-managed usernames (docs/05 "Parent-managed usernames").
 * 4 to 20 characters; a–z, digits and underscore; starts with a letter;
 * normalized by Unicode NFKC then lowercase; blocklist; never the learner's
 * full name or an email address.
 */

export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{3,19}$/;

/** Words a username may not contain: impersonation, staff-sounding and offensive terms. */
const BLOCKED_PARTS = [
  "admin", "aurele", "aurelius", "root", "support", "staff", "moderator", "mod_", "official", "system",
  "teacher", "parent", "help", "security",
  // A short offensive list; extend before public access.
  "fuck", "shit", "bitch", "cunt", "dick", "cock", "pussy", "slut", "whore", "nigg", "fag", "nazi", "hitler", "porn",
];

export function normalizeUsername(input: string): string {
  return input.normalize("NFKC").trim().toLowerCase();
}

export type UsernameProblem = "format" | "blocked" | "personal";

/** Checks a normalized username. `fullName` is the learner's display name. */
export function usernameProblem(normalized: string, fullName?: string): UsernameProblem | null {
  if (!USERNAME_PATTERN.test(normalized)) return "format";
  if (BLOCKED_PARTS.some((w) => normalized.includes(w))) return "blocked";
  if (fullName) {
    const parts = normalizeUsername(fullName)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((p) => p.length >= 2);
    const joined = parts.join("");
    const compact = normalized.replace(/_/g, "");
    if (joined.length >= 4 && compact === joined) return "personal";
    if (parts.length >= 2 && parts.every((p) => compact.includes(p))) return "personal";
  }
  return null;
}

/** Internal sign-in address for a parent-managed learner. Never shown, emailed or returned. */
export function internalLearnerEmail(userId: string): string {
  return `${userId}@learners.aurele.invalid`;
}
