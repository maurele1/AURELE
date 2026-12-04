import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, connect, expectError, IDS, inTx, PERMISSION_DENIED, UNIQUE_VIOLATION, CHECK_VIOLATION, type Q } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

const NEW = "5e000000-0000-4000-8000-0000000000b1";
const TEEN_BIRTH = "(current_date - interval '15 years')::date";
const CHILD_BIRTH = "(current_date - interval '11 years')::date";
const ADULT_BIRTH = "(current_date - interval '30 years')::date";

async function authUser(q: Q, email: string, id = NEW) {
  await q("insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')", [id, email]);
}

const addManaged = (q: Q, parent: string, username: string, birth = TEEN_BIRTH, user = NEW) =>
  q(`select public.create_parent_managed_learner($1, $2, $3, 'Synthetic Kid', ${birth}, 'US')`, [parent, user, username]);

describe("audience_for", () => {
  it("matches the docs/05 bands on exact birthdays", async () => {
    const cases: [string, string | null][] = [
      ["2016-12-05", null],
      ["2016-12-04", "child_10_12"],
      ["2013-12-05", "child_10_12"],
      ["2013-12-04", "teen_13_17"],
      ["2008-12-05", "teen_13_17"],
      ["2008-12-04", "adult"],
      ["2030-01-01", null],
    ];
    for (const [birth, expected] of cases) {
      const r = await db.query("select public.audience_for($1::date, '2026-12-04'::date) as a", [birth]);
      expect(r.rows[0].a, birth).toBe(expected);
    }
  });
});

describe("parent-managed learners", () => {
  it("a parent adds a teen: account, profile, login mapping, link and audit in one step", async () => {
    await inTx(db, async (q) => {
      await authUser(q, "x@learners.aurele.invalid");
      await addManaged(q, IDS.parent, "math_kid");
      expect((await q("select role, login_kind from public.accounts where id = $1", [NEW])).rows[0]).toEqual({ role: "learner", login_kind: "parent_managed" });
      expect((await q("select audience, country from public.learner_profiles where learner_id = $1", [NEW])).rows[0]).toEqual({ audience: "teen_13_17", country: "US" });
      expect((await q("select username_normalized, managed_by_parent from public.learner_logins where learner_id = $1", [NEW])).rows[0]).toEqual({ username_normalized: "math_kid", managed_by_parent: IDS.parent });
      expect((await q("select count(*)::int n from public.parent_links where parent_id = $1 and learner_id = $2", [IDS.parent, NEW])).rows[0].n).toBe(1);
      expect((await q("select count(*)::int n from public.audit_log where action = 'learner.created_by_parent' and actor_id = $1 and created_at = now()", [IDS.parent])).rows[0].n).toBe(1);
    });
  });

  it("only parents can add learners", async () => {
    await inTx(db, async (q) => {
      await authUser(q, "x@learners.aurele.invalid");
      await expectError(q, `select public.create_parent_managed_learner($1, $2, 'math_kid', 'Kid', ${TEEN_BIRTH}, 'US')`, [IDS.adultTester, NEW], "P0001");
    });
  });

  it("children (locked) and adults cannot be added", async () => {
    for (const birth of [CHILD_BIRTH, ADULT_BIRTH]) {
      await inTx(db, async (q) => {
        await authUser(q, "x@learners.aurele.invalid");
        await expectError(q, `select public.create_parent_managed_learner($1, $2, 'math_kid', 'Kid', ${birth}, 'US')`, [IDS.parent, NEW], "P0001");
      });
    }
  });

  it("usernames must be normalized and unique", async () => {
    await inTx(db, async (q) => {
      await authUser(q, "x@learners.aurele.invalid");
      await expectError(q, `select public.create_parent_managed_learner($1, $2, 'Math_Kid', 'Kid', ${TEEN_BIRTH}, 'US')`, [IDS.parent, NEW], CHECK_VIOLATION);
      await expectError(q, `select public.create_parent_managed_learner($1, $2, 'synth_teen', 'Kid', ${TEEN_BIRTH}, 'US')`, [IDS.parent, NEW], UNIQUE_VIOLATION);
    });
  });
});

describe("parent-only password reset", () => {
  it("the managing, linked parent may reset; the reset is recorded and audited", async () => {
    await inTx(db, async (q) => {
      const r = await q("select public.parent_managed_login_for($1, $2) as id", [IDS.parent, IDS.teen]);
      expect(r.rows[0].id).toBe(IDS.teen);
      await q("select public.record_parent_password_reset($1, $2)", [IDS.parent, IDS.teen]);
      expect((await q("select password_reset_at is not null as done from public.learner_logins where learner_id = $1", [IDS.teen])).rows[0].done).toBe(true);
      expect((await q("select count(*)::int n from public.audit_log where action = 'learner.password_reset_by_parent' and target = $1 and created_at = now()", [`account:${IDS.teen}`])).rows[0].n).toBe(1);
    });
  });

  it("an unrelated parent, a tester or the admin cannot reset", async () => {
    await inTx(db, async (q) => {
      for (const who of [IDS.otherParent, IDS.adultTester, IDS.admin]) {
        await expectError(q, "select public.parent_managed_login_for($1, $2)", [who, IDS.teen], "P0001");
        await expectError(q, "select public.record_parent_password_reset($1, $2)", [who, IDS.teen], "P0001");
      }
    });
  });

  it("the managing parent loses the right once the link is removed", async () => {
    await inTx(db, async (q) => {
      await q("delete from public.parent_links where parent_id = $1 and learner_id = $2", [IDS.parent, IDS.teen]);
      await expectError(q, "select public.parent_managed_login_for($1, $2)", [IDS.parent, IDS.teen], "P0001");
    });
  });
});

describe("teen invitations (own email)", () => {
  const HASH = "c".repeat(64);
  const create = (q: Q, birth = TEEN_BIRTH, parent: string = IDS.parent) =>
    q(`select public.create_learner_invitation($1, 'Teen@Synthetic.AURELE.invalid', 'Synthetic Teen Two', ${birth}, 'US', $2, now() + interval '7 days') as id`, [parent, HASH]);

  it("links the parent only when the teen accepts, and works once", async () => {
    await inTx(db, async (q) => {
      await create(q);
      expect((await q("select count(*)::int n from public.parent_links where parent_id = $1", [IDS.parent])).rows[0].n).toBe(2);
      await authUser(q, "teen@synthetic.aurele.invalid");
      await q("select public.accept_learner_invitation($1, $2)", [HASH, NEW]);
      expect((await q("select count(*)::int n from public.parent_links where parent_id = $1 and learner_id = $2", [IDS.parent, NEW])).rows[0].n).toBe(1);
      expect((await q("select audience from public.learner_profiles where learner_id = $1", [NEW])).rows[0].audience).toBe("teen_13_17");
      expect((await q("select login_kind from public.accounts where id = $1", [NEW])).rows[0].login_kind).toBe("email");
      const other = "5e000000-0000-4000-8000-0000000000b2";
      await authUser(q, "teen@synthetic.aurele.invalid".replace("teen@", "teen2@"), other);
      await expectError(q, "select public.accept_learner_invitation($1, $2)", [HASH, other], "P0001");
    });
  });

  it("requires the invited email and a parent, and refuses children", async () => {
    await inTx(db, async (q) => {
      await create(q);
      await authUser(q, "someone.else@synthetic.aurele.invalid");
      await expectError(q, "select public.accept_learner_invitation($1, $2)", [HASH, NEW], "P0001");
    });
    await inTx(db, async (q) => {
      await expectError(q, `select public.create_learner_invitation($1, 'a@b.co', 'X', ${TEEN_BIRTH}, 'US', $2, now() + interval '1 day')`, [IDS.adultTester, HASH], "P0001");
      await expectError(q, `select public.create_learner_invitation($1, 'a@b.co', 'X', ${CHILD_BIRTH}, 'US', $2, now() + interval '1 day')`, [IDS.parent, HASH], "P0001");
    });
  });
});

describe("login rate limits", () => {
  const KEYS = ["login:ip:test", "login:user:test"];
  it("blocks after 5 failures in the window and resets after it", async () => {
    await inTx(db, async (q) => {
      const blocked = async () => (await q("select public.rate_limit_blocked($1, 5, '15 minutes') as b", [KEYS])).rows[0].b;
      for (let i = 0; i < 4; i++) await q("select public.rate_limit_fail($1, '15 minutes')", [KEYS]);
      expect(await blocked()).toBe(false);
      await q("select public.rate_limit_fail($1, '15 minutes')", [KEYS]);
      expect(await blocked()).toBe(true);
      await q("update public.rate_limits set window_start = now() - interval '16 minutes' where key = any($1)", [KEYS]);
      expect(await blocked()).toBe(false);
      await q("select public.rate_limit_fail($1, '15 minutes')", [KEYS]);
      expect((await q("select count from public.rate_limits where key = $1", [KEYS[0]])).rows[0].count).toBe(1);
    });
  });

  it("a block on the username key alone is enough", async () => {
    await inTx(db, async (q) => {
      for (let i = 0; i < 5; i++) await q("select public.rate_limit_fail($1, '15 minutes')", [["login:user:only"]]);
      expect((await q("select public.rate_limit_blocked($1, 5, '15 minutes') as b", [["login:ip:fresh", "login:user:only"]])).rows[0].b).toBe(true);
    });
  });
});

describe("browser roles", () => {
  it("cannot run any sign-in function or read teen invitations", async () => {
    await inTx(db, async (q) => {
      await actAs(q, { role: "authenticated", id: IDS.parent });
      await expectError(q, "select public.parent_managed_login_for($1, $2)", [IDS.parent, IDS.teen], PERMISSION_DENIED);
      await expectError(q, "select public.record_parent_password_reset($1, $2)", [IDS.parent, IDS.teen], PERMISSION_DENIED);
      await expectError(q, `select public.create_parent_managed_learner($1, $2, 'math_kid', 'Kid', ${TEEN_BIRTH}, 'US')`, [IDS.parent, NEW], PERMISSION_DENIED);
      await expectError(q, "select public.rate_limit_clear($1)", [["x"]], PERMISSION_DENIED);
      await expectError(q, "select * from public.learner_invitations", [], PERMISSION_DENIED);
    });
  });
});
