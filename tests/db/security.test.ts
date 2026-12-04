import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, connect, expectError, HASH, IDS, inTx, makeExercise, PERMISSION_DENIED } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

const SECRET_TABLES = [
  "learner_invitations",
  "exercise_solutions",
  "learner_logins",
  "tester_invitations",
  "approved_testers",
  "rate_limits",
  "safety_events",
  "platform_settings",
  "feature_switches",
  "audit_log",
  "model_calls",
  "jobs",
  "organizations",
];

describe("privileges and RLS on every table", () => {
  it("every table in public has Row Level Security enabled", async () => {
    const r = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });

  it("anon and authenticated hold no INSERT, UPDATE, DELETE or TRUNCATE right on any table or view", async () => {
    const r = await db.query(`
      select c.relname, r.rolname, p.priv
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated')) r(rolname)
      cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
      where n.nspname = 'public' and c.relkind in ('r','v','m','p')
        and has_table_privilege(r.rolname, c.oid, p.priv)`);
    expect(r.rows).toEqual([]);
  });

  it("anon cannot read any table or view", async () => {
    const r = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','v','m','p') and has_table_privilege('anon', c.oid, 'SELECT')`);
    expect(r.rows).toEqual([]);
  });

  it("authenticated has no SELECT right on server-only tables", async () => {
    for (const t of SECRET_TABLES) {
      const r = await db.query("select has_table_privilege('authenticated', $1, 'SELECT') as ok", [`public.${t}`]);
      expect(r.rows[0].ok, t).toBe(false);
    }
  });

  it("anon and authenticated cannot use any sequence", async () => {
    const r = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'S'
        and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'USAGE'))`);
    expect(r.rows).toEqual([]);
  });
});

describe("a signed-in learner cannot write from the browser", () => {
  it("cannot insert attempts, exercises, evidence, consents, parent links or accounts", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      const writes: [string, unknown[]][] = [
        [
          "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter) values ($1, gen_random_uuid(), $2, 'meaningful', 'correct', false)",
          [ex, HASH],
        ],
        ["insert into public.exercises (learner_id, kind, prompt, topic) values ($1, 'problem', 'x', 't')", [IDS.adultTester]],
        ["insert into public.learning_evidence (learner_id, topic, evidence) values ($1, 't', 'applied_to_new_problem')", [IDS.adultTester]],
        ["insert into public.consents (learner_id, given_by, kind, text_version) values ($1, $1, 'adult_terms', 'x')", [IDS.adultTester]],
        ["insert into public.parent_links (parent_id, learner_id) values ($1, $2)", [IDS.adultTester, IDS.teen]],
        ["insert into public.mastery_checks (exercise_id) values ($1)", [ex]],
      ];
      for (const [sql, params] of writes) await expectError(q, sql, params, PERMISSION_DENIED);
    });
  });

  it("cannot update own exercise counter or state", async () => {
    await inTx(db, async (q) => {
      await makeExercise(q, IDS.adultTester);
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      await expectError(q, "update public.exercises set unsuccessful_attempts = 0, state = 'solution_explained'", [], PERMISSION_DENIED);
    });
  });

  it("cannot make themselves platform admin", async () => {
    await inTx(db, async (q) => {
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      await expectError(q, "update public.accounts set role = 'platform_admin' where id = $1", [IDS.adultTester], PERMISSION_DENIED);
      await expectError(q, "insert into public.approved_testers (account_id, approved_by) values ($1, $1)", [IDS.nonTester], PERMISSION_DENIED);
    });
  });

  it("cannot delete own rows", async () => {
    await inTx(db, async (q) => {
      await makeExercise(q, IDS.adultTester);
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      await expectError(q, "delete from public.exercises", [], PERMISSION_DENIED);
      await expectError(q, "delete from public.accounts where id = $1", [IDS.adultTester], PERMISSION_DENIED);
    });
  });

  it("cannot read exercise_solutions or the username mapping", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await q(
        "insert into public.exercise_solutions (exercise_id, solution, method_summary, source, confidence, self_check_passed) values ($1, 'x = 5', 'isolate x', 'generated', 'high', true)",
        [ex],
      );
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      await expectError(q, "select * from public.exercise_solutions", [], PERMISSION_DENIED);
      await expectError(q, "select * from public.learner_logins", [], PERMISSION_DENIED);
    });
  });

  it("a parent cannot read the username mapping or write a teen's password data", async () => {
    await inTx(db, async (q) => {
      await actAs(q, { role: "authenticated", id: IDS.parent });
      await expectError(q, "select * from public.learner_logins", [], PERMISSION_DENIED);
      await expectError(q, "update public.learner_logins set password_reset_at = now()", [], PERMISSION_DENIED);
    });
  });

  it("anon cannot read accounts", async () => {
    await inTx(db, async (q) => {
      await actAs(q, { role: "anon" });
      await expectError(q, "select * from public.accounts", [], PERMISSION_DENIED);
    });
  });
});
