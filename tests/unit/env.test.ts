import { describe, expect, it } from "vitest";
import { parsePublicEnv, parseServerEnv } from "@/lib/env";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-test-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
};

describe("environment validation", () => {
  it("accepts the minimum set and applies defaults", () => {
    const env = parseServerEnv(valid);
    expect(env.NEXT_PUBLIC_APP_NAME).toBe("AURÈLE");
    expect(env.NEXT_PUBLIC_DEFAULT_LANGUAGE).toBe("en");
  });

  it("treats blank optional values as missing", () => {
    const env = parseServerEnv({ ...valid, ANTHROPIC_API_KEY: "  ", SENTRY_DSN: "" });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.SENTRY_DSN).toBeUndefined();
  });

  it("rejects a missing service-role key on the server", () => {
    const rest: Record<string, string | undefined> = { ...valid, SUPABASE_SERVICE_ROLE_KEY: undefined };
    expect(() => parseServerEnv(rest)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("rejects an invalid Supabase URL", () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "not a url" })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });

  it("only allows English in Milestone 1", () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_DEFAULT_LANGUAGE: "fr" })).toThrow();
  });

  it("never includes secret values in error messages", () => {
    const secret = "super-secret-value-123";
    try {
      parseServerEnv({ ...valid, NEXT_PUBLIC_SUPABASE_URL: secret });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).not.toContain(secret);
    }
  });

  it("the public schema has no secret fields", () => {
    const env = parsePublicEnv(valid) as Record<string, unknown>;
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });
});
