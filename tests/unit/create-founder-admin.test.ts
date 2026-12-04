import { describe, expect, it, vi } from "vitest";
import { createFounderAdmin as create } from "../../scripts/create-founder-admin.mjs";

// The fake client implements only what the script uses.
const createFounderAdmin = create as unknown as (sb: unknown, input: Record<string, string>) => Promise<{ id: string }>;

type Row = Record<string, unknown>;

function fakeSupabase(opts: { admins?: Row[]; failTable?: string } = {}) {
  const inserted: Record<string, Row[]> = {};
  const deleteUser = vi.fn(async () => ({ error: null }));
  const client = {
    inserted,
    deleteUser,
    from(table: string) {
      return {
        select: () => ({ eq: () => ({ limit: async () => ({ data: opts.admins ?? [], error: null }) }) }),
        insert: async (row: Row) => {
          if (opts.failTable === table) return { error: { code: "23505" } };
          (inserted[table] ??= []).push(row);
          return { error: null };
        },
      };
    },
    auth: {
      admin: {
        inviteUserByEmail: vi.fn(async () => ({ data: { user: { id: "u-1" } }, error: null })),
        deleteUser,
      },
    },
  };
  return client;
}

describe("create-founder-admin script", () => {
  it("creates the admin account, tester approval and an audit entry", async () => {
    const sb = fakeSupabase();
    const res = await createFounderAdmin(sb, { email: " Founder@Example.com ", displayName: "Founder" });
    expect(res.id).toBe("u-1");
    expect(sb.auth.admin.inviteUserByEmail).toHaveBeenCalledWith("founder@example.com", undefined);
    expect(sb.inserted.accounts).toEqual([
      { id: "u-1", role: "platform_admin", display_name: "Founder", login_kind: "email", is_synthetic: false },
    ]);
    expect(sb.inserted.approved_testers).toEqual([{ account_id: "u-1", approved_by: "u-1" }]);
    expect(sb.inserted.audit_log?.[0]).toMatchObject({ action: "founder_admin.created", actor_id: "u-1" });
  });

  it("refuses to run when an admin already exists", async () => {
    const sb = fakeSupabase({ admins: [{ id: "x" }] });
    await expect(createFounderAdmin(sb, { email: "a@b.co", displayName: "A" })).rejects.toThrow(/already exists/);
    expect(sb.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("rejects an invalid email or name", async () => {
    const sb = fakeSupabase();
    await expect(createFounderAdmin(sb, { email: "nope", displayName: "A" })).rejects.toThrow(/email/);
    await expect(createFounderAdmin(sb, { email: "a@b.co", displayName: "" })).rejects.toThrow(/name/);
  });

  it("rolls back the auth user if a database write fails", async () => {
    const sb = fakeSupabase({ failTable: "approved_testers" });
    await expect(createFounderAdmin(sb, { email: "a@b.co", displayName: "A" })).rejects.toThrow(/rolled back/);
    expect(sb.deleteUser).toHaveBeenCalledWith("u-1");
  });
});
