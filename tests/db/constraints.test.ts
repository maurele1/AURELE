import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECK_VIOLATION, connect, expectError, HASH, IDS, inTx, makeExercise, UNIQUE_VIOLATION, type Q } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

const insertAttempt = (q: Q, fields: Record<string, unknown>) => {
  const cols = { submission_id: crypto.randomUUID(), content_hash: HASH, ...fields };
  const keys = Object.keys(cols);
  return q(
    `insert into public.attempts (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
    Object.values(cols),
  );
};

describe("seven-attempt limit in the database", () => {
  it("allows 7 and rejects 8 unsuccessful attempts", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester, { unsuccessful_attempts: 7, state: "solution_explained" });
      await expectError(q, "update public.exercises set unsuccessful_attempts = 8 where id = $1", [ex], CHECK_VIOLATION);
      await expectError(q, "update public.exercises set unsuccessful_attempts = -1 where id = $1", [ex], CHECK_VIOLATION);
    });
  });

  it("writing frozen at 7 can keep receiving revisions without error", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester, { kind: "writing", unsuccessful_attempts: 7, state: "in_progress" });
      await insertAttempt(q, { exercise_id: ex, classification: "meaningful", result: "partial", increased_counter: false, counter_after: 7 });
      await expectError(q, "update public.exercises set unsuccessful_attempts = unsuccessful_attempts + 1 where id = $1", [ex], CHECK_VIOLATION);
    });
  });

  it("attempts.counter_after never exceeds 7", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(
        q,
        "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter, counter_after) values ($1, gen_random_uuid(), $2, 'meaningful', 'incorrect', true, 8)",
        [ex, HASH],
        CHECK_VIOLATION,
      );
    });
  });

  it("the attempt limit cannot be stored as a setting", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "insert into public.platform_settings (key, value) values ('attempt_limit', '10')", [], CHECK_VIOLATION);
    });
  });
});

describe("exercise state rules", () => {
  it("writing never reaches solution_explained", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester, { kind: "writing" });
      await expectError(q, "update public.exercises set state = 'solution_explained' where id = $1", [ex], CHECK_VIOLATION);
    });
  });

  it("only quiz questions and mastery items close in 'closed'", async () => {
    await inTx(db, async (q) => {
      const problem = await makeExercise(q, IDS.adultTester);
      await expectError(q, "update public.exercises set state = 'closed' where id = $1", [problem], CHECK_VIOLATION);
      const quiz = await makeExercise(q, IDS.adultTester, { kind: "quiz_question" });
      await q("update public.exercises set state = 'closed' where id = $1", [quiz]);
    });
  });

  it("mastery items point to an original and never use the practice counter", async () => {
    await inTx(db, async (q) => {
      const original = await makeExercise(q, IDS.adultTester);
      await expectError(q, "insert into public.exercises (learner_id, purpose, kind, prompt, topic) values ($1, 'mastery_check', 'problem', 'x', 't')", [IDS.adultTester], CHECK_VIOLATION);
      const item = await makeExercise(q, IDS.adultTester, { purpose: "mastery_check", origin_exercise_id: original });
      await expectError(q, "update public.exercises set unsuccessful_attempts = 1 where id = $1", [item], CHECK_VIOLATION);
      await expectError(q, "update public.exercises set independent_tries = 3 where id = $1", [item], CHECK_VIOLATION);
      await q("update public.exercises set independent_tries = 2, state = 'closed', mastery_passed = false where id = $1", [item]);
    });
  });

  it("practice exercises never carry mastery-item fields", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "update public.exercises set independent_tries = 1 where id = $1", [ex], CHECK_VIOLATION);
      await expectError(q, "update public.exercises set mastery_passed = true where id = $1", [ex], CHECK_VIOLATION);
    });
  });

  it("a lease sets both columns or neither", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "update public.exercises set processing_submission_id = gen_random_uuid() where id = $1", [ex], CHECK_VIOLATION);
      await q("update public.exercises set processing_submission_id = gen_random_uuid(), processing_until = now() + interval '90 seconds' where id = $1", [ex]);
    });
  });

  it("each original exercise has exactly one mastery record", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await q("insert into public.mastery_checks (exercise_id) values ($1)", [ex]);
      await expectError(q, "insert into public.mastery_checks (exercise_id) values ($1)", [ex], UNIQUE_VIOLATION);
    });
  });

  it("explain-back is limited to 2 tries per round, 3 rounds, and 3 mastery items", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await q("insert into public.mastery_checks (exercise_id) values ($1)", [ex]);
      for (const [col, bad] of [["explain_back_tries", 3], ["explain_back_rounds", 4], ["mastery_items_created", 4]] as const) {
        await expectError(q, `update public.mastery_checks set ${col} = $2 where exercise_id = $1`, [ex, bad], CHECK_VIOLATION);
      }
    });
  });
});

describe("attempt records", () => {
  it("the same submission_id on one exercise is stored once", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      const sid = crypto.randomUUID();
      await insertAttempt(q, { exercise_id: ex, submission_id: sid, classification: "empty", increased_counter: false });
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, increased_counter) values ($1, $2, $3, 'empty', false)", [ex, sid, HASH], UNIQUE_VIOLATION);
    });
  });

  it("a system_error never has a result and never increases the counter", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, increased_counter) values ($1, gen_random_uuid(), $2, 'system_error', true)", [ex, HASH], CHECK_VIOLATION);
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter) values ($1, gen_random_uuid(), $2, 'system_error', 'incorrect', false)", [ex, HASH], CHECK_VIOLATION);
      await insertAttempt(q, { exercise_id: ex, classification: "system_error", increased_counter: false, counter_after: 6, outcome: "system_fallback" });
    });
  });

  it("the system fallback outcome is only for system errors", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter, outcome) values ($1, gen_random_uuid(), $2, 'meaningful', 'incorrect', true, 'system_fallback')", [ex, HASH], CHECK_VIOLATION);
    });
  });

  it("non-attempts carry no grade and never increase the counter", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      for (const c of ["clarification", "prerequisite", "empty", "random_guess", "answer_request"]) {
        await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter) values ($1, gen_random_uuid(), $2, $3, 'correct', false)", [ex, HASH, c], CHECK_VIOLATION);
        await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, increased_counter) values ($1, gen_random_uuid(), $2, $3, true)", [ex, HASH, c], CHECK_VIOLATION);
      }
    });
  });

  it("a correct submission never increases the counter", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, result, increased_counter) values ($1, gen_random_uuid(), $2, 'meaningful', 'correct', true)", [ex, HASH], CHECK_VIOLATION);
    });
  });

  it("content_hash must be a SHA-256 hex digest", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.adultTester);
      await expectError(q, "insert into public.attempts (exercise_id, submission_id, content_hash, classification, increased_counter) values ($1, gen_random_uuid(), 'my answer is 5', 'empty', false)", [ex], CHECK_VIOLATION);
    });
  });
});

describe("settings, switches and logins", () => {
  it("the children audience switch cannot be turned on", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "update public.feature_switches set enabled = true where key = 'audience.child_10_12'", [], CHECK_VIOLATION);
    });
  });

  it("min_age_live must be a number between 10 and 99", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "update public.platform_settings set value = '9' where key = 'min_age_live'", [], CHECK_VIOLATION);
      await expectError(q, "update public.platform_settings set value = '\"13\"' where key = 'min_age_live'", [], CHECK_VIOLATION);
    });
  });

  it("usernames are stored normalized and unique", async () => {
    await inTx(db, async (q) => {
      for (const bad of ["Synth_Teen2", "1abc", "abc", "a".repeat(21), "bad-name"]) {
        await expectError(q, "update public.learner_logins set username_normalized = $1 where learner_id = $2", [bad, IDS.teen], CHECK_VIOLATION);
      }
    });
  });

  it("a parent cannot be linked to themselves", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "insert into public.parent_links (parent_id, learner_id) values ($1, $1)", [IDS.parent], CHECK_VIOLATION);
    });
  });

  it("job error codes cannot hold free text", async () => {
    await inTx(db, async (q) => {
      await expectError(q, "insert into public.jobs (kind, error_code) values ('extract', 'Failed on Jane Doe homework.pdf')", [], CHECK_VIOLATION);
    });
  });
});

describe("account deletion cascades", () => {
  it("deleting the auth user removes the learner's rows", async () => {
    await inTx(db, async (q) => {
      const ex = await makeExercise(q, IDS.teen);
      await q("insert into public.mastery_checks (exercise_id) values ($1)", [ex]);
      await q("delete from auth.users where id = $1", [IDS.teen]);
      for (const [t, col] of [["accounts", "id"], ["learner_profiles", "learner_id"], ["learner_logins", "learner_id"], ["parent_links", "learner_id"], ["exercises", "learner_id"]]) {
        const r = await q(`select count(*)::int as n from public.${t} where ${col} = $1`, [IDS.teen]);
        expect(r.rows[0].n, t).toBe(0);
      }
      expect((await q("select count(*)::int as n from public.mastery_checks where exercise_id = $1", [ex])).rows[0].n).toBe(0);
    });
  });
});
