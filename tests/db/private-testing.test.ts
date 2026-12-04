import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, connect, expectError, IDS, inTx, PERMISSION_DENIED, type Q } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

const HASH1 = "1".repeat(64);
const NEW_USER = "5e000000-0000-4000-8000-0000000000aa";

async function newAuthUser(q: Q, email: string, id = NEW_USER) {
  await q("insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')", [id, email]);
}

async function invite(q: Q, email = "invitee@synthetic.aurele.invalid", hash = HASH1, expires = "now() + interval '7 days'") {
  const r = await q(`select public.create_tester_invitation($1, $2, $3, ${expires}) as id`, [IDS.admin, email, hash]);
  return r.rows[0].id as string;
}

describe("server-only functions", () => {
  it("cannot be executed by browser roles", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      await inTx(db, async (q) => {
        await actAs(q, role === "anon" ? { role } : { role, id: IDS.nonTester });
        await expectError(q, "select public.create_tester_invitation($1, 'a@b.co', $2, now() + interval '1 day')", [IDS.admin, HASH1], PERMISSION_DENIED);
        await expectError(q, "select public.accept_tester_invitation($1, $2, 'x')", [HASH1, IDS.nonTester], PERMISSION_DENIED);
        await expectError(q, "select public.revoke_tester($1, $2, 'x')", [IDS.admin, IDS.adultTester], PERMISSION_DENIED);
      });
    }
  });
});

describe("create_tester_invitation", () => {
  it("stores the hash and writes an audit entry", async () => {
    await inTx(db, async (q) => {
      const id = await invite(q, " Invitee@Synthetic.AURELE.invalid ");
      const inv = (await q("select email, token_hash, invited_by from public.tester_invitations where id = $1", [id])).rows[0];
      expect(inv).toEqual({ email: "invitee@synthetic.aurele.invalid", token_hash: HASH1, invited_by: IDS.admin });
      const audit = await q("select action from public.audit_log where target = $1", [`tester_invitation:${id}`]);
      expect(audit.rows.map((r) => r.action)).toEqual(["tester_invitation.created"]);
    });
  });

  it("refuses non-admins, bad hashes and bad expiry", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "select public.create_tester_invitation($1, 'a@b.co', $2, now() + interval '1 day')", [IDS.adultTester, HASH1], "P0001");
      await expectError(q, "select public.create_tester_invitation($1, 'a@b.co', 'raw-token', now() + interval '1 day')", [IDS.admin], "P0001");
      await expectError(q, "select public.create_tester_invitation($1, 'a@b.co', $2, now() - interval '1 day')", [IDS.admin, HASH1], "P0001");
      await expectError(q, "select public.create_tester_invitation($1, 'not-an-email', $2, now() + interval '1 day')", [IDS.admin, HASH1], "P0001");
    });
  });
});

describe("accept_tester_invitation", () => {
  it("creates an adult learner account, approves it, marks the invitation used and audits", async () => {
    await inTx(db, async (q) => {
      const id = await invite(q);
      await newAuthUser(q, "invitee@synthetic.aurele.invalid");
      await q("select public.accept_tester_invitation($1, $2, 'New Tester')", [HASH1, NEW_USER]);
      expect((await q("select role, is_synthetic from public.accounts where id = $1", [NEW_USER])).rows[0]).toEqual({ role: "learner", is_synthetic: false });
      expect((await q("select approved_by, revoked_at from public.approved_testers where account_id = $1", [NEW_USER])).rows[0]).toEqual({ approved_by: IDS.admin, revoked_at: null });
      expect((await q("select used_by from public.tester_invitations where id = $1", [id])).rows[0].used_by).toBe(NEW_USER);
      expect((await q("select count(*)::int as n from public.audit_log where action = 'tester_invitation.accepted' and actor_id = $1", [NEW_USER])).rows[0].n).toBe(1);
    });
  });

  it("is single use", async () => {
    await inTx(db, async (q) => {
      await invite(q);
      await newAuthUser(q, "invitee@synthetic.aurele.invalid");
      await q("select public.accept_tester_invitation($1, $2, 'New Tester')", [HASH1, NEW_USER]);
      const other = "5e000000-0000-4000-8000-0000000000ab";
      await newAuthUser(q, "invitee@synthetic.aurele.invalid".replace("invitee", "other"), other);
      await expectError(q, "select public.accept_tester_invitation($1, $2, 'Again')", [HASH1, other], "P0001");
    });
  });

  it("refuses an expired invitation", async () => {
    await inTx(db, async (q) => {
      const id = await invite(q);
      await q("update public.tester_invitations set expires_at = now() - interval '1 minute' where id = $1", [id]);
      await newAuthUser(q, "invitee@synthetic.aurele.invalid");
      await expectError(q, "select public.accept_tester_invitation($1, $2, 'Late')", [HASH1, NEW_USER], "P0001");
      expect((await q("select count(*)::int as n from public.accounts where id = $1", [NEW_USER])).rows[0].n).toBe(0);
    });
  });

  it("refuses a user whose email differs from the invitation", async () => {
    await inTx(db, async (q) => {
      await invite(q);
      await newAuthUser(q, "someone.else@synthetic.aurele.invalid");
      await expectError(q, "select public.accept_tester_invitation($1, $2, 'Wrong')", [HASH1, NEW_USER], "P0001");
    });
  });

  it("refuses an unknown token", async () => {
    await inTx(db, async (q) => {
      await newAuthUser(q, "invitee@synthetic.aurele.invalid");
      await expectError(q, "select public.accept_tester_invitation($1, $2, 'Nobody')", ["2".repeat(64), NEW_USER], "P0001");
    });
  });
});

describe("revoke_tester", () => {
  it("revokes an active tester with a reason and audit entry", async () => {
    await inTx(db, async (q) => {
      await q("select public.revoke_tester($1, $2, 'Test finished')", [IDS.admin, IDS.adultTester]);
      expect((await q("select revoked_at is not null as r from public.approved_testers where account_id = $1", [IDS.adultTester])).rows[0].r).toBe(true);
      const audit = (await q("select reason from public.audit_log where action = 'tester.revoked' and target = $1", [`account:${IDS.adultTester}`])).rows;
      expect(audit).toEqual([{ reason: "Test finished" }]);
    });
  });

  it("requires an admin, a reason, an active tester, and never revokes the admin", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "select public.revoke_tester($1, $2, 'x')", [IDS.adultTester, IDS.adultTester], "P0001");
      await expectError(q, "select public.revoke_tester($1, $2, '  ')", [IDS.admin, IDS.adultTester], "P0001");
      await expectError(q, "select public.revoke_tester($1, $2, 'x')", [IDS.admin, IDS.nonTester], "P0001");
      await expectError(q, "select public.revoke_tester($1, $2, 'x')", [IDS.admin, IDS.admin], "P0001");
    });
  });
});

describe("deleting an invited tester", () => {
  it("is not blocked by the invitation, which stays spent", async () => {
    await inTx(db, async (q) => {
      const id = await invite(q);
      await newAuthUser(q, "invitee@synthetic.aurele.invalid");
      await q("select public.accept_tester_invitation($1, $2, 'New Tester')", [HASH1, NEW_USER]);
      await q("delete from auth.users where id = $1", [NEW_USER]);
      const inv = (await q("select used_by, used_at is not null as spent from public.tester_invitations where id = $1", [id])).rows[0];
      expect(inv).toEqual({ used_by: null, spent: true });
    });
  });
});
