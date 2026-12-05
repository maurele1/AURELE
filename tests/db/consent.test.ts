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

const PERMISSION = "consent.parent_permission.v0.1";
const TEEN = "agreement.teen.v0.1";
const ADULT = "agreement.adult.v0.1";
const NEW = "5e000000-0000-4000-8000-0000000000c1";

const err = async (q: Q, sql: string, params: unknown[], message: string) => {
  await q("savepoint e");
  try {
    await q(sql, params);
  } catch (e) {
    await q("rollback to savepoint e");
    expect((e as Error).message).toBe(message);
    return;
  }
  throw new Error(`Expected ${message} from ${sql}`);
};
const give = (q: Q, parent: string = IDS.parent, learner: string = IDS.teen, version = PERMISSION) =>
  q("select public.record_parent_permission($1, $2, $3) as id", [parent, learner, version]);
const agree = (q: Q, learner: string, kind: string, version: string, rule: string | null = null) =>
  q("select public.record_learner_agreement($1, $2, $3, $4) as id", [learner, kind, version, rule]);
const active = async (q: Q, learner: string, kind: string) =>
  (await q("select count(*)::int n from public.consents where learner_id = $1 and kind = $2 and withdrawn_at is null", [learner, kind])).rows[0].n as number;

describe("every server-only function", () => {
  it("is SECURITY DEFINER code that browser roles cannot execute (except the RLS helper)", async () => {
    const r = await db.query(`
      select p.oid::regprocedure::text as fn,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as auth
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef`);
    const open = r.rows.filter((x) => (x.anon || x.auth) && !String(x.fn).startsWith("is_linked_parent_of("));
    expect(open).toEqual([]);
    expect(r.rows.map((x) => x.fn)).toEqual(expect.arrayContaining([
      "save_learner_profile(uuid,date,text,text,text,text[],text)",
      "record_parent_permission(uuid,uuid,text)",
      "withdraw_parent_permission(uuid,uuid)",
      "record_learner_agreement(uuid,text,text,text)",
    ]));
  });

  it("a signed-in teen cannot call them or insert a consent directly", async () => {
    await inTx(db, async (q) => {
      await actAs(q, { role: "authenticated", id: IDS.teen });
      await expectError(q, "select public.record_parent_permission($1, $2, $3)", [IDS.parent, IDS.teen, PERMISSION], PERMISSION_DENIED);
      await expectError(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.teen, TEEN], PERMISSION_DENIED);
      await expectError(
        q,
        "insert into public.consents (learner_id, given_by, kind, text_version) values ($1, $2, 'parent_permission', $3)",
        [IDS.teen, IDS.parent, PERMISSION],
        PERMISSION_DENIED,
      );
    });
  });
});

describe("parent permission (T4)", () => {
  it("the linked parent gives it once, with the version id and an audit entry; a double tap records nothing new", async () => {
    await inTx(db, async (q) => {
      const a = (await give(q)).rows[0].id;
      const b = (await give(q)).rows[0].id;
      expect(b).toBe(a);
      const c = (await q("select given_by, method, text_version from public.consents where id = $1", [a])).rows[0];
      expect(c).toEqual({ given_by: IDS.parent, method: "parent_account", text_version: PERMISSION });
      expect((await q("select count(*)::int n from public.audit_log where action = 'consent.parent_permission.given' and created_at = now()")).rows[0].n).toBe(1);
    });
  });

  it("an unlinked parent, the teen, an adult or the admin cannot give it", async () => {
    await inTx(db, async (q) => {
      for (const who of [IDS.otherParent, IDS.teen, IDS.adultTester, IDS.admin]) {
        await err(q, "select public.record_parent_permission($1, $2, $3)", [who, IDS.teen, PERMISSION], "not_linked");
      }
      expect(await active(q, IDS.teen, "parent_permission")).toBe(0);
    });
  });

  it("a child needs verified parental consent: refused", async () => {
    await inTx(db, async (q) => {
      await err(q, "select public.record_parent_permission($1, $2, $3)", [IDS.parent, IDS.child, PERMISSION], "vpc_required");
    });
  });

  it("a paused teen cannot get new permission, but permission can still be withdrawn", async () => {
    await inTx(db, async (q) => {
      await give(q);
      await q("update public.learner_profiles set status = 'paused' where learner_id = $1", [IDS.teen]);
      await err(q, "select public.record_parent_permission($1, $2, $3)", [IDS.parent, IDS.teen, "consent.parent_permission.v0.2"], "not_active");
      await q("select public.withdraw_parent_permission($1, $2)", [IDS.parent, IDS.teen]);
      expect(await active(q, IDS.teen, "parent_permission")).toBe(0);
    });
  });

  it("withdrawal: linked parent only, audited, and a new text version replaces the old permission", async () => {
    await inTx(db, async (q) => {
      await give(q);
      await err(q, "select public.withdraw_parent_permission($1, $2)", [IDS.otherParent, IDS.teen], "not_linked");
      expect(await active(q, IDS.teen, "parent_permission")).toBe(1);
      await q("select public.withdraw_parent_permission($1, $2)", [IDS.parent, IDS.teen]);
      expect(await active(q, IDS.teen, "parent_permission")).toBe(0);
      expect((await q("select count(*)::int n from public.audit_log where action = 'consent.parent_permission.withdrawn' and created_at = now()")).rows[0].n).toBe(1);

      await give(q);
      await give(q, IDS.parent, IDS.teen, "consent.parent_permission.v0.2");
      const rows = (await q("select text_version, withdrawn_at is null as active from public.consents where learner_id = $1 and kind = 'parent_permission' order by given_at, text_version", [IDS.teen])).rows;
      expect(rows.filter((r) => r.active)).toEqual([{ text_version: "consent.parent_permission.v0.2", active: true }]);
    });
  });

  it("only one active consent of each kind can exist, and version ids must be well formed", async () => {
    await inTx(db, async (q) => {
      await give(q);
      await expectError(q, "insert into public.consents (learner_id, given_by, kind, text_version) values ($1, $2, 'parent_permission', $3)", [IDS.teen, IDS.parent, PERMISSION], "23505");
      await expectError(q, "select public.record_parent_permission($1, $2, 'not a version')", [IDS.parent, IDS.teen], "23514");
    });
  });
});

describe("the learner's own agreement", () => {
  it("a teen cannot agree before the linked parent's permission", async () => {
    await inTx(db, async (q) => {
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.teen, TEEN], "needs_parent_permission");
      // Permission "given" by an unlinked account does not count either.
      await q("insert into public.consents (learner_id, given_by, kind, text_version) values ($1, $2, 'parent_permission', $3)", [IDS.teen, IDS.otherParent, PERMISSION]);
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.teen, TEEN], "needs_parent_permission");
    });
  });

  it("after permission the teen agrees to T1 (not T3, no personal rule); audited and recorded once", async () => {
    await inTx(db, async (q) => {
      await give(q);
      await err(q, "select public.record_learner_agreement($1, 'adult_terms', $2, null)", [IDS.teen, ADULT], "wrong_agreement");
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, 'my rule')", [IDS.teen, TEEN], "wrong_agreement");
      const a = (await agree(q, IDS.teen, "responsibility_agreement", TEEN)).rows[0].id;
      expect((await agree(q, IDS.teen, "responsibility_agreement", TEEN)).rows[0].id).toBe(a);
      expect((await q("select given_by, method from public.consents where id = $1", [a])).rows[0]).toEqual({ given_by: IDS.teen, method: "in_app" });
      expect((await q("select count(*)::int n from public.audit_log where action = 'consent.responsibility_agreement.given' and created_at = now()")).rows[0].n).toBe(1);
    });
  });

  it("a child and a paused teen cannot agree", async () => {
    await inTx(db, async (q) => {
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.child, TEEN], "vpc_required");
      await give(q);
      await q("update public.learner_profiles set status = 'paused' where learner_id = $1", [IDS.teen]);
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.teen, TEEN], "not_active");
    });
  });

  it("an adult agrees to T3 with an optional personal rule (at most 200 characters)", async () => {
    await inTx(db, async (q) => {
      await err(q, "select public.record_learner_agreement($1, 'responsibility_agreement', $2, null)", [IDS.adultTester, TEEN], "wrong_agreement");
      await err(q, "select public.record_learner_agreement($1, 'adult_terms', $2, $3)", [IDS.adultTester, ADULT, "x".repeat(201)], "invalid_rule");
      await agree(q, IDS.adultTester, "adult_terms", ADULT, "  I solve first, then ask.  ");
      expect((await q("select personal_ai_rule from public.learner_profiles where learner_id = $1", [IDS.adultTester])).rows[0].personal_ai_rule).toBe("I solve first, then ask.");
      expect(await active(q, IDS.adultTester, "adult_terms")).toBe(1);
    });
  });

  it("parents and admins cannot record a learner agreement for themselves", async () => {
    await inTx(db, async (q) => {
      for (const who of [IDS.parent, IDS.admin]) {
        await err(q, "select public.record_learner_agreement($1, 'adult_terms', $2, null)", [who, ADULT], "not_a_learner");
      }
    });
  });
});

describe("save_learner_profile", () => {
  async function newLearner(q: Q) {
    await q("insert into auth.users (id, email, aud, role) values ($1, 'new.adult@synthetic.aurele.invalid', 'authenticated', 'authenticated')", [NEW]);
    await q("insert into public.accounts (id, role, display_name, login_kind, is_synthetic) values ($1, 'learner', 'Synthetic New Adult', 'email', true)", [NEW]);
  }
  const save = (q: Q, id: string, birth: string | null, country: string | null, subjects = ["Math", " math ", "Physics"]) =>
    q("select public.save_learner_profile($1, $2::date, $3, 'US college', 'first year', $4, 'en')", [id, birth, country, subjects]);

  it("an adult creates their profile once (audited); subjects are cleaned", async () => {
    await inTx(db, async (q) => {
      await newLearner(q);
      await save(q, NEW, "1990-05-01", "US");
      const p = (await q("select audience, country, subjects, curriculum from public.learner_profiles where learner_id = $1", [NEW])).rows[0];
      expect(p).toEqual({ audience: "adult", country: "US", subjects: ["math", "physics"], curriculum: "US college" });
      expect((await q("select count(*)::int n from public.audit_log where action = 'learner_profile.created' and created_at = now()")).rows[0].n).toBe(1);
    });
  });

  it("refuses anyone under 18 creating their own profile, and stores nothing", async () => {
    await inTx(db, async (q) => {
      await newLearner(q);
      await err(q, "select public.save_learner_profile($1, (current_date - interval '15 years')::date, 'US', 'x', 'y', '{math}', 'en')", [NEW], "adult_only");
      expect((await q("select count(*)::int n from public.learner_profiles where learner_id = $1", [NEW])).rows[0].n).toBe(0);
    });
  });

  it("updates never change birth date, audience or country (a teen completes the parent-made profile)", async () => {
    await inTx(db, async (q) => {
      const before = (await q("select birth_date, audience, country from public.learner_profiles where learner_id = $1", [IDS.teen])).rows[0];
      await save(q, IDS.teen, "1980-01-01", "FR");
      const after = (await q("select birth_date, audience, country, level from public.learner_profiles where learner_id = $1", [IDS.teen])).rows[0];
      expect({ birth_date: after.birth_date, audience: after.audience, country: after.country }).toEqual(before);
      expect(after.level).toBe("first year");
    });
  });

  it("rejects empty or oversized fields, too many subjects, non-learners and paused learners", async () => {
    await inTx(db, async (q) => {
      await err(q, "select public.save_learner_profile($1, null, null, '', 'x', '{math}', 'en')", [IDS.teen], "invalid_profile");
      await err(q, "select public.save_learner_profile($1, null, null, 'x', 'x', '{}', 'en')", [IDS.teen], "invalid_profile");
      await err(q, "select public.save_learner_profile($1, null, null, 'x', 'x', $2, 'en')", [IDS.teen, Array.from({ length: 11 }, (_, i) => `s${i}`)], "invalid_profile");
      await err(q, "select public.save_learner_profile($1, null, null, 'x', 'x', '{math}', 'en')", [IDS.parent], "not_a_learner");
      await q("update public.learner_profiles set status = 'paused' where learner_id = $1", [IDS.teen]);
      await err(q, "select public.save_learner_profile($1, null, null, 'x', 'x', '{math}', 'en')", [IDS.teen], "not_active");
    });
  });
});
