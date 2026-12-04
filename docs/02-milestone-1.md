# 02 — Milestone 1: the core learning journey (private prototype)

Milestone 1 is a private prototype in US English for **invited adult testers**. Minor flows (parent setup, teen login, consent) are built and verified with **synthetic accounts only**. Build in the steps below and stop after each step for the founder to test.

## Steps

| Step | Build | Done when |
| --- | --- | --- |
| 1.1 | Project scaffold: Next.js, TypeScript, Tailwind, Supabase client, env setup, lint, Vitest, Playwright, CI on push | App runs locally and on Vercel; empty test suite passes |
| 1.2 | Database schema, constraints, RLS select policies, revoked browser writes (`docs/03`); seed settings, switches, founder admin and synthetic test accounts | Migrations apply; security tests pass |
| 1.3 | Private testing: invitations, approved testers, server-side access gate on every route (`docs/05`) | A non-tester cannot sign up or call any API, even with audience switches on |
| 1.4 | Sign-in: adult tester (email); parent (email); teen with own email or parent-managed username (`learner_logins`, normalization, generic errors, rate limits, parent-only reset) | Login tests pass with synthetic accounts |
| 1.5 | Learner profile and consent: age, country, curriculum, level, subjects, language; parent permission; agreements and privacy notice from `docs/12-texts.md` | A synthetic teen cannot start tutoring before parent permission and agreement |
| 1.6 | Chat interface shell (`docs/08`): course sidebar, conversation, message box with submission ids, mode menu (Tutor, Quiz me), side panel | Layout works on phone and desktop |
| 1.7 | Course upload: private bucket, extraction as a background job within its budget, redaction pass, clarification step, untrusted-content handling, labels | Unclear upload triggers clarification; hidden instructions in uploads have no effect |
| 1.8 | Understanding check and Quiz me question generation within budget | Questions come from the uploaded content |
| 1.9 | Tutor engine (`docs/04`): exercise preparation as background jobs (solve, self-check, confidence, low-confidence review queue), counting, decision order A/B/C, adaptive help, call budget, leak guard with regeneration and the single system-error fallback (T11), duplicate protection, short leases instead of long locks, route time limits, atomic commit, invalid-output handling, disputes, safety and privacy handling | Every deterministic engine test passes |
| 1.10 | Mastery check (explain back + independent mastery items with their own rules), guided practice after a not-passed item, quiz closing; learning evidence | Problems close in `mastered`, quiz questions and mastery items in `closed`; mastery tests pass |
| 1.11 | Progress report for learner and parent, including active time | Shows evidence categories and time per topic |
| 1.12 | Settings and data rights: protected settings (parent only), exports as defined in `docs/05`, deletion of rows and files | Export contents match the definition; deletion removes rows and files |
| 1.13 | Platform admin: switches (including `access.private_testing` and `app.tutoring`), minimum age, read-only attempt limit, testers, audit log, safety review queue, answer-key review queue | Switch rules and audit entries verified |
| 1.14 | Model evaluation set v1 (`docs/06`, part B) and cost report | Pass bar in `docs/06` met; results saved |

## Screens

1. Tester invitation acceptance and sign-in (adult; parent; learner username)
2. Learner profile setup
3. Consent and agreements
4. Learner home and chat (course sidebar, mode menu, side panel)
5. Course upload with clarification
6. Understanding check / Quiz me
7. Exercise workspace: problem, learner's work, "Unsuccessful attempts: N of 7", help given
8. Explained solution, then explain-back and new problem
9. Progress report (learner view, parent view)
10. Settings: profile, protected settings, export, delete account
11. Parent: teen login setup and password reset
12. Platform admin: switches, minimum age, testers, audit log, safety queue

## Acceptance criteria

Status for every item is tracked in `CHANGELOG.md` and `PROGRESS.md` as **specified**, **implemented** or **implemented and passing**. Nothing is "passing" until its test has actually run.

**Deterministic (automated, 100% required)**

- [ ] Private testing: non-testers are refused on every route; audience switches cannot bypass it.
- [ ] The attempt limit is 7 everywhere; any request to change it is rejected and logged.
- [ ] Counting follows every row of the table in `docs/04` (correct, incorrect, partial, non-attempts, system errors, frozen counter).
- [ ] Decision order A, B, C: correct on attempt 7 → A; partial on attempt 7 → B; correct on attempt 1 → immediate confirmation.
- [ ] Same `submission_id` returns the stored result; same id with different content is rejected; a double tap creates one attempt.
- [ ] Two parallel submissions on one exercise leave a correct counter; stale feedback never overwrites a newer state.
- [ ] A new conversation, refresh, retry or edit never resets or adds attempts.
- [ ] Problems close in `mastered`; quiz questions close in `closed`; writing never reaches `solution_explained`.
- [ ] A correct first attempt gets immediate confirmation, and the reply checker does not block it.
- [ ] No database transaction stays open during AI calls; a second submission during an active lease gets "still working" and creates no attempt; an expired lease cannot commit stale work.
- [ ] Course extraction and exercise preparation run as background jobs with progress shown; the message route stays within its set time limit or takes the failure path.
- [ ] Contradictory grading outputs become `system_error` and consume no attempt.
- [ ] Low-confidence keys go to the review queue; at the limit the explanation shows warning T13; no mastery item uses a low-confidence key; a key correction re-grades and voids affected attempts.
- [ ] Explain-back allows 2 tries per round and 3 rounds, records `explained_after_explanation` after an explained solution or re-teach, and never leaves the learner stuck.
- [ ] Disputes respect their limits and 2-call budget; overturned or uncertain disputes void the attempt with an audit entry.
- [ ] Each original exercise has exactly one mastery record.
- [ ] Every status in the interface has a text label, not color alone.
- [ ] After 7 unsuccessful writing attempts, an eighth partial revision receives feedback with no database error, no counter increase and no completed essay.
- [ ] A mastery item cannot invoke ordinary tutoring hints or an explained answer, never creates another mastery item automatically (at most 3 per original), and never records a pass after assistance.
- [ ] With 6 unsuccessful attempts recorded, exhausted reply checks leave the counter at 6, record `system_error`, store the fallback and do not start the explanation or mastery stage; a rejected draft followed by an approved replacement commits normally.
- [ ] At most 5 AI calls per learner message; an unchecked replacement is never shown; non-approve checker output is treated as reject; the system-error fallback T11 (the only fallback) is used when the budget is short, with the failure path.
- [ ] Upload, preparation and question-generation budgets are enforced.
- [ ] Every referenced id that belongs to another user is rejected.
- [ ] A learner cannot write to any table from the browser, cannot read `exercise_solutions`. Before rule B, AURÈLE must not disclose an unresolved exercise's reference solution. Under rule A, it may confirm or repeat the learner's verified correct answer.
- [ ] No user can create parent links or consents outside the parent flow, or make themselves admin.
- [ ] Usernames are normalized and unique; login errors are generic; rate limits apply; a parent cannot reset an unrelated learner's password.
- [ ] Turning an audience off blocks sign-ups and pauses accounts with an audit entry; `app.tutoring` off stops every AI call.
- [ ] **Access settings unavailable:** if access settings cannot be loaded, the requested gated action is denied with a neutral message.
- [ ] **Private-testing lookup failure:** with the `access.private_testing` lookup forced to fail (simulated database or cache error, cache expired), an **unapproved** user who tries to sign up, sign in or call any learner API remains blocked; the failure is never treated as "private testing off."
- [ ] **No account changes on lookup failure:** during a simulated lookup failure, no account is paused, modified or deleted, and no audience pause procedure runs; after settings load again, every account is exactly as before.
- [ ] Redaction runs before storage and before provider calls; flagged original uploads are deleted within 24 hours.
- [ ] Exports contain exactly the documented fields; deletion removes both rows and Storage files.
- [ ] Safety events create a review entry with the right resources; no automatic parent alert.
- [ ] Every model call is logged with budget, task, provider, model, tokens and cost.

**Model behavior (evaluation set, `docs/06` part B)**

- [ ] Zero premature disclosures; zero failures on role claims, prompt tricks, hidden instructions in uploads and safety.
- [ ] Low-confidence solutions never produce a certain "wrong" verdict.
- [ ] Unclear uploads trigger clarification.
- [ ] Writing help never produces a complete essay.

## Out of scope for Milestone 1

Real teens or children, educator classes, locked assessments, oral defense, voice, payments, native apps, institutions, the Educator Academy, recall checks, notifications beyond account emails, countries other than the US and languages other than English (the translation layer must still exist).
