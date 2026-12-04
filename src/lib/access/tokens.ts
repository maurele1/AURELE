import { createHash, randomBytes } from "node:crypto";

/** A new invitation token (shown once) and its SHA-256 hash (the only thing stored). */
export function newInvitationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const INVITATION_DAYS = 7;
