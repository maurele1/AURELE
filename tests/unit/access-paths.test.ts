import { describe, expect, it } from "vitest";
import { isAdminPath, isPublicPath } from "@/lib/access/paths";
import { hashToken, newInvitationToken, TOKEN_PATTERN } from "@/lib/access/tokens";

describe("public paths", () => {
  it("only the listed pages and routes skip the gate", () => {
    for (const p of ["/", "/sign-in", "/unavailable", "/no-access", "/api/auth/sign-in", "/api/invitations/accept", "/invite/abc"]) {
      expect(isPublicPath(p), p).toBe(true);
    }
    for (const p of ["/home", "/api/me", "/admin/testers", "/api/admin/invitations", "/invite", "/invite/", "/invite/a/b", "/sign-in/x", "/api/auth/sign-in/x"]) {
      expect(isPublicPath(p), p).toBe(false);
    }
  });

  it("recognizes admin areas", () => {
    expect(isAdminPath("/admin/testers")).toBe(true);
    expect(isAdminPath("/api/admin/invitations")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
  });
});

describe("invitation tokens", () => {
  it("are random, URL-safe, and only their SHA-256 hash is stored", () => {
    const a = newInvitationToken();
    const b = newInvitationToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token).toMatch(TOKEN_PATTERN);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });
});
