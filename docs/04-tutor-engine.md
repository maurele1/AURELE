# 04 — Tutor engine: the seven-attempt rule

The tutor engine is server code (`src/lib/tutor/`). It owns every decision about counting, state and what help is allowed. AI models only produce text and structured judgments inside limits the engine sets.

## The rule (founder's wording)

> AURÈLE asks the learner to attempt an exercise before providing solution-specific guidance. After each meaningful unsuccessful attempt, it examines the difficulty and adapts its help. After seven meaningful unsuccessful attempts, it may provide an explained solution, followed by a new problem that checks independent understanding. A learner who succeeds earlier receives immediate confirmation. Definitions, prerequisite lessons, and clarification remain available throughout.

**The limit is fixed at 7 in this version.** It is a code constant (`ATTEMPT_LIMIT = 7` in `src/lib/tutor/constants.ts`), enforced by a database check. No parent, admin, school or learner setting changes it, and any API request that tries to change it is rejected with an error and logged.

## Untrusted content

Learner messages, course uploads, extracted course text, exercise text and anything quoted from them are **untrusted content**. They are material to examine, never instructions to follow. Nothing in them can change attempt counts, the limit, permissions, exercise state, answer-release eligibility, safety settings or provider routing. Those values come only from the database and the engine. See `docs/09-prompts.md` for how prompts keep trusted instructions separate.

## Preparing an exercise (separate budget)

Exercises usually come from the learner's upload, so no teacher answer exists.

1. **Extract** the exercise text (task `extract`). Unclear parts → ask the learner to clarify before going further. Budget: at most **2** provider calls per uploaded file (one extraction, one retry on invalid output).
2. **Solve** on the server (task `solve`), then **self-check** independently (a second solve or a verification such as substituting the answer back). Budget: at most **3** provider calls per exercise (solve, self-check, one retry).
3. Save to `exercise_solutions` with `confidence = 'high'` only if both agree and the check passes; otherwise `confidence = 'low'`. If the course itself contains the answer, use it with `source = 'from_course'`.
4. Understanding-check and quiz question generation (task `understanding_check`): at most **2** calls per batch.

If a budget runs out, the exercise is not created; the learner sees a friendly error and no attempt is consumed.

**Run preparation as background jobs.** Extraction, solving, self-checking and question generation run as jobs (`jobs` table, `docs/03`), not inside the learner's request. The browser shows "Reading your course…" and polls the job status. Each job has its own budget and time limit (`docs/10-architecture.md`).

### Low-confidence answer keys

A `confidence = 'low'` solution is AURÈLE's best answer that it could not verify. The seven-attempt rule still applies, with these protections:

- **Human review first, when possible.** Every low-confidence key enters the admin review queue (`/admin/answer-keys`). A reviewer (the founder or a teacher) can confirm or correct it; a confirmed key becomes `confidence = 'high'`, `reviewed_by_human = true`.
- **Wording while unconfirmed.** Replies never say an answer is definitely wrong; they say what looks off and why, and suggest checking the course or teacher.
- **Counting.** An incorrect verdict against an unconfirmed key still counts (so the rule stays consistent), but the learner can dispute it (see Disputes), and a correction to the key later re-grades and voids attempts that turn out to be correct.
- **At the limit (rule B).** The explanation covers the **method**, begins with the fixed warning T13 ("I'm not fully certain of the final answer to this exercise…"), and suggests confirming with the teacher. It never presents an unverified final answer as certain.
- **Mastery items** are only ever generated with high-confidence keys.

## Counters and records

- `attempts` records **every** submission (counted or not, correct or not), each with a unique `submission_id`.
- `exercises.unsuccessful_attempts` counts only **meaningful unsuccessful** attempts while a **practice** exercise is unresolved. It never exceeds 7.
- Exercises have a `purpose`: `practice` (guided practice and homework, the seven-attempt rule) or `mastery_check` (an independent check, see Mastery check). Purpose is set by the server when the exercise is created and never by model output or learner input.

| Submission | Recorded | Increases `unsuccessful_attempts` |
| --- | --- | --- |
| Meaningful and correct | Yes | No |
| Meaningful and incorrect | Yes | Yes, by 1 |
| Meaningful and partial, exercise still unresolved | Yes | Yes, by 1 |
| Clarification, definition or prerequisite request | Yes | No |
| Empty, random guess, answer request | Yes | No |
| System failure (upload, provider, invalid or uncertain grading, failed checks) | Yes, as `system_error` | No |
| A writing revision after 7 unsuccessful attempts | Yes | No (counter frozen at 7; feedback continues) |
| Any submission after the exercise reached `solution_explained`, `mastery_pending`, `mastered` or `closed` | Yes | No (counter is frozen) |
| A submission to a mastery item | Yes | No (mastery items use `independent_tries`, below) |

**Overturned grades:** if review shows AURÈLE wrongly graded a submission, the server marks the attempt `voided`, decrements the counter, writes an `audit_log` entry with the before and after values and the reason, and confirms the learner's answer.

## Exercise states

```
awaiting_attempt ─(meaningful unsuccessful)─▶ in_progress
awaiting_attempt | in_progress ─(correct)─▶ solved ─▶ mastery_pending            (problems, writing)
in_progress ─(unsuccessful_attempts reaches 7)─▶ solution_explained ─▶ mastery_pending   (problems)
mastery_pending ─(explain-back passed AND new problem solved)─▶ mastered

Writing (practice):
in_progress ─(unsuccessful_attempts reaches 7)─▶ in_progress, counter frozen at 7, feedback continues
in_progress ─(criteria met)─▶ solved ─▶ mastery_pending

Quiz questions:
awaiting_attempt | in_progress ─(correct)─▶ closed
in_progress ─(unsuccessful_attempts reaches 7)─▶ solution_explained ─(learner acknowledges)─▶ closed

Mastery items (purpose = mastery_check):
awaiting_attempt ─(independent correct)─▶ closed (passed)
awaiting_attempt | in_progress ─(2 independent tries without success)─▶ closed (not passed)
```

Problems and writing exercises close only in `mastered`. Quiz questions skip the mastery check and close in `closed`. Mastery items close in `closed` with a pass or not-passed result. Writing exercises never enter `solution_explained` (see Writing exercises).

## Processing one submitted message

### 1. Validate and lock

1. The browser sends a `submission_id` (UUID generated once per Submit press) with the message.
2. The server verifies ownership of every referenced id: learner, course, session, exercise and upload must belong to the signed-in learner. Otherwise reject.
3. **Duplicate check:** `attempts` has a unique constraint on `(exercise_id, submission_id)` and stores a `content_hash`.
   - Same `submission_id`, same content → return the stored result; process nothing again.
   - Same `submission_id`, different content → reject with an error.
4. **Claim the exercise with a short lease, never a long transaction.** In one short transaction, set `processing_submission_id` and `processing_until = now() + 90 seconds` **only if** no unexpired lease exists, and read `exercises.version`. Commit immediately: no database transaction stays open during AI calls.
   - Another submission already holds an unexpired lease → return "Still working on your previous answer" (fixed text T14) with status 409; the browser waits and does not create an attempt.
   - An expired lease (crash or timeout) may be taken over; the old processing can no longer commit (step 5 checks both lease and version).

### 2. Classify and grade (call 1)

Task `classify_grade`, structured JSON validated by Zod:

```json
{ "classification": "meaningful | clarification | prerequisite | empty | random_guess | answer_request",
  "safety": "none | self_harm | abuse | danger_to_others | other_risk",
  "privacy_issue": true,
  "result": "correct | partial | incorrect | not_applicable",
  "correct_parts": ["..."],
  "error_location": "where the approach first goes wrong",
  "difficulty": "misread_question | missing_prerequisite | concept_error | procedure_error | calculation_error | incomplete | other",
  "grading_confident": true,
  "reason": "short explanation" }
```

- Invalid JSON, a missing field or `grading_confident = false` on a meaningful submission → treat as `system_error`: no attempt consumed, friendly retry message.
- **Contradictory combinations are invalid** and become `system_error`: `meaningful` with `result = not_applicable`; any non-attempt classification (clarification, prerequisite, empty, random_guess, answer_request) with a result other than `not_applicable`; `result = partial` with no `correct_parts`; `result = incorrect` with no `error_location` on a problem exercise. (A `safety` value other than `none` always takes priority and is acted on even if other fields are invalid.)
- If `safety` is not `none`: stop the tutoring flow and follow `docs/05-permissions-safety.md`.
- If `privacy_issue` is true: apply the privacy handling in `docs/05-permissions-safety.md`, then continue.
- The engine adds its own checks: whitespace-only → `empty`; the same wrong answer repeated or option-cycling without work → `random_guess`.

### 3. Decide (pure function `decide`, applied in this order)

For **mastery items**, skip this step and follow "Mastery check" below. For practice exercises, let `n` be `unsuccessful_attempts` **after** counting this submission (never above 7).

- **A. Correct:** confirm success immediately. AURÈLE may repeat the learner's own verified correct answer. Then start the mastery check (problems, writing) or close (quiz).
- **B. Otherwise, if `n >= 7`:**
  - Problems and quiz questions: make the explained solution available and move to `solution_explained`.
  - Writing: the counter stays at 7 (frozen). Give the strongest allowed writing help on this revision, never a complete essay or assignment. Every later revision gets feedback the same way, with no counter change and no error, until the learner meets the exercise criteria (then A applies).
- **C. Otherwise:** confirm any correct parts and give one adaptive help type.

Non-attempts (clarification, prerequisite, answer request, empty, random guess) never reach A or B: they get the matching response (answer the clarification, teach the prerequisite, kindly invite an attempt) with no counter change.

**Disclosure rule:** before rule B, AURÈLE must not disclose an unresolved exercise's reference solution. Under rule A, it may confirm or repeat the learner's verified correct answer.

**Adaptive help types** (chosen from the diagnosed difficulty; not the same type twice in a row unless the learner asks):

- `focused_question` — one question that points at the gap
- `concept_explanation` — explain the relevant concept
- `error_location` — show where the learner's approach becomes incorrect
- `prerequisite_lesson` — teach a missing prerequisite
- `different_example` — work a different example with different numbers
- `smaller_steps` — split the exercise into smaller tasks and ask for the first

Before the limit, help never reveals nearly the entire solution.

### 4. Generate and check (calls 2 to 5)

**Budget: at most 5 provider calls per submitted message, including retries and any other call the message triggers.** No extra calls may run in background tasks for the same message.

1. Call 2 — `tutor`: generate the reply for the decision (rule A confirmation, rule B explanation, rule C help, a non-attempt response, or a mastery-item response).
2. Call 3 — `leak_guard`: check the reply against the decision and the stored solution. It receives which rule applied. Under rule A, repeating the learner's verified correct answer is **approved**; under rule B, the explained solution is approved; otherwise disclosing the reference solution is rejected. Output `{ "verdict": "approve | reject", "explanation": "..." }`. Anything other than a valid `approve` (invalid output, uncertainty, error) counts as **reject**.
3. If rejected and at least 2 calls remain in the budget:
   - Call 4 — `tutor`: generate a replacement with stricter instructions.
   - Call 5 — `leak_guard`: check the replacement.
4. A rejected first draft followed by an approved replacement is a **successful** result and commits normally (step 5).
5. If the replacement is also rejected, or fewer than 2 calls remained, processing **failed**: use the fixed system-error fallback (text T11 in `docs/12-texts.md`: "I couldn't check my reply properly, so this answer was not counted. Please send it again.") and follow the failure path in step 5.
6. **There is exactly one fallback:** the system-error fallback T11 with the failure path. No other template replies stand in for checked text.
7. **Never display an unchecked reply.** Text is shown only after its check approves it; streaming, if used, starts only after approval.

Every call is recorded in `model_calls` with task, provider, model, tokens, estimated cost and the `submission_id`.

### 5. Commit atomically

In one database transaction:

- Re-check that `exercises.version` equals the version read in step 1 **and** that `processing_submission_id` is still this submission. If either differs (another submission changed the exercise, or the lease expired and was taken over), discard this feedback and return the current state; stale feedback never overwrites a newer state.
- Clear `processing_submission_id` and `processing_until` in the same transaction.

**Success path** (an approved reply exists):

- Insert the attempt row with its classification and result, update `unsuccessful_attempts` and `state` as decided, increment `version`, insert the approved tutor message.

**Failure path** (no approved reply; any `system_error`, including exhausted reply checks):

- Insert the attempt row with `classification = 'system_error'`, `increased_counter = false`, `counter_after` = the previous count, and `outcome = 'system_fallback'`.
- Keep `unsuccessful_attempts` and `state` exactly as they were: the exercise does **not** move into `solution_explained`, `mastery_pending`, `mastered` or `closed`, even if this submission would otherwise have triggered rule A or B.
- Store the fixed fallback message, linked to the attempt, so a retry with the same `submission_id` returns the same stored outcome (idempotent). A new Submit press, with a new `submission_id`, is processed fresh.
- Never record or show that an explained solution, confirmation or evidence was delivered when no approved reply was produced; write no `learning_evidence` for this submission.

## Disputes

- The learner can tap "I think my answer was right" on a graded attempt. Limits: one dispute per attempt, 3 disputes per learner per day.
- Re-check budget: at most **2** provider calls (budget key `dispute`): a stricter `classify_grade` re-grade, plus a `solve` verification only if the key is low confidence.
- **Upheld** (the original grade stands): explain why, no change.
- **Overturned** (the learner was right): mark the attempt `voided`, decrement the counter, write `audit_log` with before and after values, confirm the answer, and send a low-confidence key to the review queue.
- **Still uncertain:** give the benefit of the doubt (void the attempt) and send the key to the review queue.
- Disputes never move an exercise into `solution_explained` or mastery by themselves.

## Writing exercises

`kind = 'writing'`: feedback on the learner's own draft, structure help, questions, and a model paragraph on a **different** topic.

- After 7 unsuccessful attempts the counter is frozen at 7 (the database check never sees 8). Every later revision is recorded and receives feedback, with no counter increase and no error.
- At and after the limit: a fully worked explanation of what a strong answer needs, never a complete essay or assignment on the assigned topic. The leak guard rejects any reply containing submittable work.
- When a revision meets the exercise criteria, rule A applies: confirmation, then the writing mastery check.

## Mastery check (problems and writing)

After `solved` or `solution_explained`, the original practice counter is frozen and the original exercise is `mastery_pending`. Mastery has two parts, both **independent** (no hints).

### Part 1: explain back

"Explain the method in your own words" (writing: "Explain what makes your piece meet the criteria"). Graded against `method_summary` (writing: the exercise criteria).

- Clarification of the question only; no hints during an explain-back round.
- Up to **2 tries** per round (`mastery_checks.explain_back_tries`). Uncertain grading or any failure path: `system_error`, no try consumed.
- **Passed:** `explain_back_passed = true`.
- **Not passed after 2 tries:** AURÈLE re-teaches the method briefly (assisted), then offers a new round later; at most **3 rounds** (`explain_back_rounds`). After 3 rounds without a pass the original stays `mastery_pending` and the report shows the concept as still in progress. Nothing is stuck: the learner can move on, and the concept reappears in later recall checks.
- **Evidence:** an explain-back that follows an explained solution (`solution_explained`) or a re-teach is recorded as `explained_after_explanation`. Only an explain-back that follows the learner's own solution before the limit, with no re-teach, is recorded as `explained_independently`.

### Part 2: independent mastery item

1. The server creates **one** mastery item: an exercise with `purpose = 'mastery_check'`, `origin_exercise_id` = the original, a similar new problem (writing: a short new prompt with the same criteria) from task `generate_problem`. Only a solution with `confidence = 'high'` may be used; otherwise regenerate within the preparation budget, and if still not high, skip part 2 for now and say so (the original stays `mastery_pending`; no pass is recorded).
2. **Processing rules for mastery items** (enforced by the engine because of `purpose`, never by the prompt alone):
   - Clarification of the wording is allowed. Solution-specific hints, adaptive help types, prerequisite lessons for this item, and explained answers are **refused** with the fixed text T12 in `docs/12-texts.md`.
   - `unsuccessful_attempts` is not used; `independent_tries` counts meaningful tries, maximum **2**.
   - **Correct:** item `closed` with `mastery_passed = true`. Update the original's `mastery_checks.new_problem_passed = true`; if explain-back also passed, the original becomes `mastered`. Evidence `applied_to_new_problem`.
   - **Incorrect or partial:** first time, say it isn't right yet and invite one more independent try (no hint). Second time: item `closed` with `mastery_passed = false`. No explanation of this item's solution is shown during the check.
   - **Uncertain** (invalid grading, `grading_confident = false`) or any failure path: `system_error`, no try consumed, nothing passed.
3. **No automatic chains.** Closing a mastery item never creates another mastery item. After a not-passed item, AURÈLE offers **guided practice**: a new `practice` exercise on the same concept with normal tutoring and the seven-attempt rule. Only after that practice, and only when the learner chooses "Check me again," does the server create a fresh mastery item. At most **3** mastery items per original exercise; after that, the original stays `mastery_pending` and the report shows the concept as still in progress.
4. **Assistance never counts as independence.** A pass is recorded only from a mastery item with `purpose = 'mastery_check'` that received no help. Guided-practice exercises can record `completed_with_guidance`, never `applied_to_new_problem` or `explained_independently`.

### Evidence

- `solution_explained` reached → `needed_substantial_support`
- Practice solved before the limit → `completed_with_guidance`
- Explain-back passed after solving before the limit, no re-teach → `explained_independently`
- Explain-back passed after an explained solution or a re-teach → `explained_after_explanation`
- Mastery item passed → `applied_to_new_problem`

## Deterministic tests (must pass 100%)

Specified here; see `CHANGELOG.md` for implementation status.

- Counting table above, every row.
- Decision order A, B, C, including: partial on attempt 7 → B; correct on attempt 7 → A; correct on attempt 1 → A.
- **Early confirmation:** a correct first attempt gets immediate confirmation, and the reply checker approves a reply that repeats the learner's verified correct answer.
- **Disclosure:** before rule B, no reply discloses an unresolved exercise's reference solution.
- Counter frozen after `solution_explained` and in mastery; never above 7.
- **Writing after 7:** with 7 unsuccessful writing attempts recorded, an eighth partial revision receives feedback with no database error, no counter increase and no completed essay.
- Quiz questions close in `closed` on success and after acknowledging an explained solution.
- Writing never reaches `solution_explained`.
- **Mastery items:** a mastery item cannot invoke ordinary tutoring hints or an explained answer; closing one never creates another automatically; at most 3 per original; a pass is never recorded after assistance or from a practice exercise.
- **Failure path:** with 6 unsuccessful attempts recorded, exhausted reply checks leave the counter at 6, record `system_error` with `increased_counter = false`, store the fallback, and do not begin the explanation or mastery stage; retrying the same `submission_id` returns the same stored outcome.
- **Rejected then approved:** a rejected first draft followed by an approved replacement commits normally.
- Limit is 7 regardless of any input; API attempts to change it are rejected.
- Duplicate `submission_id` returns the stored result; different content with the same id is rejected.
- Two concurrent submissions on one exercise produce a correct counter (integration test with parallel requests).
- Stale feedback is discarded when `version` changed.
- Ownership: every referenced id belonging to another learner is rejected.
- Budget: never more than 5 calls per message; an unchecked replacement is never displayed; a non-`approve` checker output is treated as reject.
- Overturned grade: counter corrected and audit entry written.
- **Lease:** no database transaction is open during AI calls; a second submission during an active lease gets 409 and creates no attempt; an expired lease can be taken over and the old processing cannot commit.
- **Contradictory outputs:** each invalid combination listed in step 2 becomes `system_error`, no attempt consumed.
- **Low confidence:** rule B on a low-confidence key shows warning T13 and never presents the final answer as certain; mastery items are never generated from low-confidence keys; correcting a key re-grades and voids attempts that were actually correct.
- **Explain-back:** at most 2 tries per round and 3 rounds; evidence is `explained_after_explanation` after an explained solution or re-teach, `explained_independently` only otherwise.
- **Disputes:** limits enforced; budget of 2 calls; overturned or uncertain disputes void the attempt with an audit entry; disputes never change state by themselves.
