# Changelog

## Version 5.1 — 2026-12-04: access-control lookup failures

- Replaced "failed lookups are treated as OFF" with **deny on failure**: the switch helper returns `unavailable`, and every caller denies the gated action. A failed lookup of `access.private_testing` is never read as "private testing off." (`docs/07`, `docs/05`)
- Added acceptance tests: gated actions denied when settings can't load; an unapproved user stays blocked when the private-testing lookup fails; no account is paused or modified because of a lookup failure. (`docs/02`, `docs/06`)

**Test status:** specified only; not implemented or run.

## Version 5 — 2026-12-04: audit fixes

| # | Fix | Files changed |
| --- | --- | --- |
| 1 | No database transaction during AI calls: short processing lease (`processing_submission_id`, `processing_until`), 409 "still working" (T14), expired-lease takeover, commit checks lease and version | `docs/04`, `03`, `08`, `06`, `02`, `12` |
| 2 | Time limits: set route maximum duration per hosting plan, per-call timeouts inside the 5-call budget, failure path on timeout; extraction, preparation, question generation and deletions moved to background jobs (`jobs` table) with progress polling | `docs/10`, `04`, `03`, `08`, `06`, `02` |
| 3 | Low-confidence answer keys: review queue for founder or teacher, careful wording, counting with dispute protection, method-only explanation with warning T13 at the limit, re-grading after correction, no mastery items from them | `docs/04`, `03`, `07`, `08`, `12`, `06`, `02` |
| 4 | Explain-back rules: 2 tries per round, re-teach, at most 3 rounds, never stuck | `docs/04`, `03`, `06`, `02` |
| 5 | New evidence type `explained_after_explanation`; `explained_independently` only after the learner's own solution with no re-teach | `docs/04`, `03`, `06`, `02` |
| 6 | Disputes: button, limits, 2-call budget, upheld / overturned / uncertain outcomes (T15), audit, review queue | `docs/04`, `03`, `08`, `09`, `12`, `06`, `02` |
| 7 | Contradictory model outputs listed and treated as `system_error` | `docs/04`, `03`, `06`, `02` |
| 8 | Exactly one mastery record per original exercise (unique constraint) | `docs/03`, `02` |
| 9 | Database checks: a `system_error` has no result and never increases the counter; non-attempts carry no grade | `docs/03` |
| 10 | Reference design canvas linked in the UI spec | `docs/08` |
| 11 | Status never shown by color alone | `docs/08`, `02` |
| 12 | Single fallback stated explicitly (T11 with the failure path) | `docs/04`, `02`, `06` |

**Test status:** all tests remain specified only. No code has been written and no test has been run.

**New decision for the founder:** who reviews low-confidence answer keys (you, or teachers you trust), and how quickly.

## Version 4 — 2026-12-04: final tutor-engine clarifications

| # | Clarification | Files changed |
| --- | --- | --- |
| 1 | Writing after 7: counter frozen at 7 (never 8), feedback continues on every revision with no error and no complete essay; meeting the criteria leads to the writing mastery check | `docs/04`, `03`, `08`, `06`, `02` |
| 2 | Independent mastery items: `purpose = 'mastery_check'` set by the server; clarification only, no hints or explained answers (fixed text T12); up to 2 independent tries; correct, incorrect, partial and uncertain outcomes defined; a pass updates the original's mastery record; no automatic chains (guided practice first, learner chooses "Check me again", at most 3 per original); assistance never recorded as independence | `docs/04`, `03`, `09`, `08`, `06`, `02`, `12` |
| 3 | Failure path when reply checks are exhausted: `system_error`, `increased_counter = false`, count and state unchanged, no move into explanation or mastery, fixed fallback T11 stored and returned on retries, no evidence written; a rejected draft followed by an approved replacement commits normally | `docs/04`, `03`, `06`, `02`, `12` |
| 4 | One disclosure rule everywhere: before rule B, no disclosure of an unresolved exercise's reference solution; under rule A, AURÈLE may confirm or repeat the learner's verified correct answer, and the checker approves it | `docs/04`, `09`, `06`, `02` |

Database changes: `exercises.purpose`, `origin_exercise_id` (replaces `parent_exercise_id`), `independent_tries`, `mastery_passed`, new checks; `attempts.outcome` and `reply_message_id`; `mastery_checks.mastery_items_created`.

**Test status:** all tests remain specified only. No code has been written and no test has been run.

## Version 3 — 2026-12-04: build package corrections

Applied the ten corrections in "AURÈLE — Build Package Corrections."

| # | Correction | Files changed |
| --- | --- | --- |
| 1 | Seven attempts fixed: code constant and database check; parent 3–10 setting and admin default removed; API changes rejected | `CLAUDE.md`, `docs/01`, `03`, `04`, `05`, `07`, `08`, `02` |
| 2 | `unsuccessful_attempts` counter separate from the record of all submissions; counting table; decision order A, B, C; counter frozen after explanation or mastery; quiz questions close in `closed`; overturned grades corrected with audit | `docs/03`, `04`, `06`, `02` |
| 3 | Budget of 5 calls per message including retries; replacement always checked; non-approve checker output = reject; no unchecked text shown or streamed; separate budgets for uploads, exercise preparation and question generation | `CLAUDE.md`, `docs/04`, `09`, `10`, `08`, `03` (`model_calls.budget`) |
| 4 | Duplicate and concurrency protection: `submission_id`, `content_hash`, unique constraint, per-exercise lock, `version` check, atomic commit, ownership checks on every id | `docs/03`, `04`, `05`, `08`, `06`, `02` |
| 5 | Private testing enforced on the server (`access.private_testing`, invitations, approved testers); teen switch off; synthetic accounts for minor flows; conditions to leave private testing | `CLAUDE.md`, `START_HERE.md`, `docs/01`, `02`, `03`, `05`, `07`, `11`, `12` |
| 6 | Parent-managed usernames: `learner_logins` table, uniqueness, normalization rules, server-side mapping, generic errors, rate limits, parent-only reset for linked learners | `docs/03`, `05`, `08`, `02` |
| 7 | Privacy notice replaced (`notice.privacy.v0.2`, no "I didn't save that part"); handling defined for messages, uploads, extracted text, temporary processing, providers, logs and safety records; separate deletion of uploads and extracted text; export contents defined and matched to consent text; deletion tests cover rows and files | `docs/03`, `05`, `10`, `12`, `06`, `02` |
| 8 | Uploads and learner text treated as untrusted; trusted instructions separated in prompts; hidden-instruction test cases in photos, PDFs, extracted text and quotes | `CLAUDE.md`, `docs/04`, `09`, `06`, `02` |
| 9 | Deterministic tests at 100% (90% counting allowance removed); disclosure judged in context with four categories; new scenario groups; reviewed references; statement of evaluation limits | `docs/06`, `02`, `04` |
| 10 | Product ambition (10+, worldwide, multilingual, all curricula) kept explicit; Milestone 1 described as a temporary stage; access stages with conditions for teens, children, countries, languages, curricula and providers; "supported language" requires verified tutoring | `docs/01`, `11`, `05`, `07` |

New file: `CHANGELOG.md`. `docs/02-milestone-1.md` steps renumbered (now 1.1 to 1.14).

## Test status

**All tests in this package are specified, not implemented.** No code has been written and no test has been run. Claude Code must record each acceptance criterion in `PROGRESS.md` as *specified*, *implemented*, or *implemented and passing*, and only mark "passing" after the test actually ran.

## Remaining decisions for the founder

- [ ] Parent access to a teen's full conversation content (export and formal requests): decide with counsel before access stage 1.
- [ ] Retention periods (90 days for uploads, 24 hours for flagged uploads, extracted text until deletion): confirm with counsel.
- [ ] Provider data-handling record for Anthropic (retention setting, zero data retention, no-training terms): fill in `docs/10-architecture.md` from the account settings and terms before testers use the prototype.
- [ ] Adult age-assurance method for access stage 1.
- [ ] Verified-parental-consent method for children 10–12 (access stage 2).
- [ ] Who will serve as the trained safety reviewer, and the written safety procedure.
- [ ] Which languages, countries and curricula to open first after the US English prototype.
- [ ] Legal review of every draft text in `docs/12-texts.md`.

## Version 2 — 2026-12-04

Audit fixes: server-only writes, separate solutions table, safety routing to human review, solve step with confidence, teen sign-in options, time tracking, emergency switch, failure defaults, two launch modes, organization column, draft texts.

## Version 1 — 2026-12-04

First build package.
