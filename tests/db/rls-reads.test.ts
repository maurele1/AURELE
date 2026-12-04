import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, backToOwner, connect, expectError, HASH, IDS, inTx, makeExercise, PERMISSION_DENIED, type Q } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

/** Content for the teen (linked to the parent) and the adult tester (not linked). */
async function fixtures(q: Q) {
  const out: Record<string, string> = {};
  for (const [name, learner] of [["teen", IDS.teen], ["adult", IDS.adultTester]] as const) {
    const course = (await q("insert into public.courses (learner_id, subject, title) values ($1, 'math', 'Algebra') returning id", [learner])).rows[0].id;
    await q("insert into public.course_uploads (course_id, storage_path, file_delete_after) values ($1, 'x/y.pdf', now() + interval '90 days')", [course]);
    const session = (await q("insert into public.sessions (learner_id, course_id, active_seconds) values ($1, $2, 120) returning id", [learner, course])).rows[0].id;
    await q("insert into public.messages (session_id, sender, body) values ($1, 'learner', 'my private message')", [session]);
    const ex = await makeExercise(q, learner, { course_id: course });
    await q(
      "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter, counter_after) values ($1, gen_random_uuid(), $2, 'meaningful', 'incorrect', true, 1)",
      [ex, HASH],
    );
    await q("insert into public.mastery_checks (exercise_id) values ($1)", [ex]);
    await q("insert into public.learning_evidence (learner_id, topic, evidence, exercise_id) values ($1, 'linear equations', 'completed_with_guidance', $2)", [learner, ex]);
    await q("insert into public.jobs (learner_id, kind, target_id, error_code) values ($1, 'extract', $2, 'timeout')", [learner, course]);
    await q("insert into public.consents (learner_id, given_by, kind, text_version) values ($1, $1, 'privacy_notice', 'notice.privacy.v0.2')", [learner]);
    out[`${name}Course`] = course;
    out[`${name}Session`] = session;
    out[`${name}Exercise`] = ex;
  }
  return out;
}

const count = async (q: Q, sql: string, params: unknown[] = []) => Number((await q(`select count(*) as n from (${sql}) s`, params)).rows[0].n);

describe("learners read only their own rows", () => {
  it("the adult tester sees their content and nothing of the teen's", async () => {
    await inTx(db, async (q) => {
      const f = await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.adultTester });
      for (const t of ["courses", "sessions", "exercises", "learning_evidence", "consents"]) {
        const rows = (await q(`select learner_id from public.${t}`)).rows;
        expect(rows.length, t).toBeGreaterThan(0);
        expect(rows.every((r) => r.learner_id === IDS.adultTester), t).toBe(true);
      }
      expect(await count(q, "select * from public.course_uploads")).toBe(1);
      expect(await count(q, "select * from public.messages")).toBe(1);
      expect(await count(q, "select * from public.attempts")).toBe(1);
      expect(await count(q, "select * from public.mastery_checks")).toBe(1);
      expect(await count(q, "select * from public.exercises where id = $1", [f.teenExercise])).toBe(0);
      expect((await q("select id from public.accounts")).rows.map((r) => r.id)).toEqual([IDS.adultTester]);
      expect((await q("select learner_id from public.learner_profiles")).rows.map((r) => r.learner_id)).toEqual([IDS.adultTester]);
    });
  });

  it("a learner sees their own job status without error codes", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.teen });
      const jobs = await q("select * from public.my_jobs");
      expect(jobs.rows).toHaveLength(1);
      expect(Object.keys(jobs.rows[0])).not.toContain("error_code");
      expect(Object.keys(jobs.rows[0])).not.toContain("learner_id");
    });
  });
});

describe("linked parents", () => {
  it("see a linked teen's progress, profile and consents", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.parent });
      expect(await count(q, "select * from public.exercises where learner_id = $1", [IDS.teen])).toBe(1);
      expect(await count(q, "select * from public.attempts")).toBe(1);
      expect(await count(q, "select * from public.mastery_checks")).toBe(1);
      expect(await count(q, "select * from public.learning_evidence where learner_id = $1", [IDS.teen])).toBe(1);
      expect(await count(q, "select * from public.learner_profiles where learner_id = $1", [IDS.teen])).toBe(1);
      expect(await count(q, "select * from public.consents where learner_id = $1", [IDS.teen])).toBe(1);
      const ids = (await q("select id from public.accounts order by id")).rows.map((r) => r.id);
      expect(ids).toEqual([IDS.parent, IDS.teen, IDS.child].sort());
    });
  });

  it("never see a linked teen's courses, uploads, sessions or messages", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.parent });
      for (const t of ["courses", "course_uploads", "sessions", "messages"]) {
        expect(await count(q, `select * from public.${t}`), t).toBe(0);
      }
      await expectError(q, "select * from public.jobs", [], PERMISSION_DENIED);
      expect(await count(q, "select * from public.my_jobs")).toBe(0);
    });
  });

  it("see session times of linked learners only, with no content columns", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.parent });
      const r = await q("select * from public.parent_session_times");
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0].learner_id).toBe(IDS.teen);
      expect(Object.keys(r.rows[0]).sort()).toEqual(["active_seconds", "ended_at", "learner_id", "session_id", "started_at"]);
    });
  });

  it("see nothing of an unlinked learner", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.parent });
      for (const t of ["exercises", "learning_evidence", "learner_profiles", "consents"]) {
        expect(await count(q, `select * from public.${t} where learner_id = $1`, [IDS.adultTester]), t).toBe(0);
      }
      expect(await count(q, "select * from public.accounts where id = $1", [IDS.adultTester])).toBe(0);
    });
  });

  it("a learner listed as parent in a link but without the parent role gains nothing", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      // Simulate a bad link row written by mistake: a learner "linked" to another learner.
      await q("insert into public.parent_links (parent_id, learner_id) values ($1, $2)", [IDS.nonTester, IDS.adultTester]);
      await actAs(q, { role: "authenticated", id: IDS.nonTester });
      expect(await count(q, "select * from public.exercises where learner_id = $1", [IDS.adultTester])).toBe(0);
      await backToOwner(q);
    });
  });
});

describe("other roles", () => {
  it("the platform admin has no browser read access to learner content", async () => {
    await inTx(db, async (q) => {
      await fixtures(q);
      await actAs(q, { role: "authenticated", id: IDS.admin });
      for (const t of ["courses", "messages", "exercises", "attempts", "learning_evidence"]) {
        expect(await count(q, `select * from public.${t}`), t).toBe(0);
      }
    });
  });
});
