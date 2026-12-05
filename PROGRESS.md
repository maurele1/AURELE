# PROGRESS

Status words follow CLAUDE.md rule 15: **specified** (written in docs, no code), **implemented** (code exists, test not run or not passing), **implemented and passing** (its test actually ran and passed). Nothing is marked passing unless it ran.

## Steps

| Step | Status | Notes |
| --- | --- | --- |
| 1.1 Project scaffold | Implemented; local checks and CI passing; Vercel pending | See "Step 1.1" below |
| 1.2 Database schema and security | Implemented and passing (local Postgres and real local Supabase in CI) | See "Step 1.2" below. Not yet applied to the hosted Supabase project |
| 1.3 Private testing gate | Implemented and passing (local Supabase stack and CI run https://github.com/maurele1/AURELE/actions/runs/47437512961) | See "Step 1.3" below |
| 1.4 Sign-in: testers, parents, teen usernames | Implemented and passing (local Supabase stack and CI run https://github.com/maurele1/AURELE/actions/runs/47446694782) | See "Step 1.4" below |
| 1.5 Learner profile and consent | Implemented and passing (local Supabase stack and CI run https://github.com/maurele1/AURELE/actions/runs/47471987284) | See "Step 1.5" below |
| 1.6 – 1.14 | Not started | |

## Step 1.1 — project scaffold (2026-12-04)

Done when (docs/02): "App runs locally and on Vercel; empty test suite passes."

| Check | Status | Evidence |
| --- | --- | --- |
| `npm run lint` | Implemented and passing | Ran locally 2026-12-04 |
| `npm run typecheck` (strict TypeScript) | Implemented and passing | Ran locally 2026-12-04 |
| `npm test` (Vitest, 12 unit tests: env validation, fixed text T6 word for word, architecture rules) | Implemented and passing | Ran locally 2026-12-04 |
| `npm run build` | Implemented and passing | Ran locally 2026-12-04 |
| `npm run check:bundle` (no server secret in the browser bundle) | Implemented and passing | Ran locally with sentinel secrets 2026-12-04 |
| `npm run test:e2e` (Playwright, phone 375 px and desktop) | Implemented and passing | Ran locally against a production build 2026-12-04 (6 tests) |
| CI on push (GitHub Actions) | Implemented and passing | First run green 2026-12-04: https://github.com/maurele1/AURELE/actions/runs/47345650856 |
| App runs on Vercel | Not yet | Needs the founder to import the repo in Vercel |

## Step 1.2 — database schema and security (2026-12-04)

Done when (docs/02): "Migrations apply; security tests pass."

| Check | Status | Evidence |
| --- | --- | --- |
| Migrations apply | Implemented and passing | Real local Supabase in CI run https://github.com/maurele1/AURELE/actions/runs/47409337684 (job `database`), and plain Postgres 16 with `tests/db/supabase-shim.sql` |
| Database tests (`npm run test:db`, 47 tests): RLS on every table, no browser write grants, no anon reads, secret tables unreadable, own-row and linked-parent reads, parent sees no course content or messages, content-free views, all check constraints, cascades on account deletion, defaults | Implemented and passing | Same CI run; also locally. A deliberate weakening (extra grant, open policy, RLS off) made 5 tests fail as expected |
| Unit tests for the founder admin script and the attempt-limit constant | Implemented and passing | `npm test`, 19 tests |
| Applied to the hosted Supabase project | Not yet | Founder runs `supabase link` and `supabase db push` (see report) |

## Step 1.3 — private testing (2026-12-04)

Done when (docs/02): "A non-tester cannot sign up or call any API, even with audience switches on."

| Check | Status | Evidence |
| --- | --- | --- |
| Unit tests: switch reader (on/off/unavailable, 30 s cache, fail closed, country scope), gate decisions, public paths, tokens, every API route wrapped in `withAccess`, every non-public page calls `requirePageAccess` | Implemented and passing | `npm test`, 40 tests, 2026-12-04 |
| Database tests: invitation, acceptance and revoke functions (single use, expiry, email match, admin only, audit, not executable from the browser), invited tester deletion | Implemented and passing | `npm run test:db`, 58 tests, real local Supabase and plain Postgres, 2026-12-04 |
| End-to-end tests against a real local Supabase (`npm run test:e2e:supabase`, 7 tests): anonymous refused on every gated page and API; non-tester and parent cannot sign in with the teen switch on; a revoked tester's live session refused everywhere; testers in, admin pages admin-only; settings unavailable → neutral denial, admin status view still works; private-testing lookup failure keeps an unapproved user blocked and changes no account; invitation flow end to end, link single-use | Implemented and passing | Ran locally 2026-12-04; CI job `database` runs them on every push |

## Step 1.4 — sign-in for testers, parents and teens (2026-12-04)

Done when (docs/02): "Login tests pass with synthetic accounts."

| Check | Status | Evidence |
| --- | --- | --- |
| Unit tests: username normalization (NFKC, trim, lowercase), format, blocked and personal-looking usernames; age and audience from birth date | Implemented and passing | `npm test`, 54 tests, 2026-12-04 |
| Database tests: parent adds a teen (account, profile, login, link, audit in one step), only parents, only teens, unique normalized usernames, learner invitations single use and email-bound, parent-only reset (managing linked parent only, audited), rate-limit functions, none executable from the browser | Implemented and passing | `npm run test:db`, 71 tests, real local Supabase, 2026-12-04 |
| End-to-end tests on a real local Supabase (`npm run test:e2e:supabase`, 17 tests in total, 10 new): username login with generic errors (wrong name, wrong password, paused account all give the same text); rate limit after 5 failures, even with the right password; parent cannot add a teen while the teen audience is off, nor a child ever; parent adds a teen with a username; only the managing linked parent can reset the password; parent invites a teen by email, link single use; magic link for a tester works, a non-tester's link leads to "no access", an unknown address gets the same reply; admin invites a parent tester, roles stay in their own areas | Implemented and passing | Ran locally 2026-12-04; CI job `database` runs them on every push |
| Private testing still applies | Implemented and passing | Teens and children never pass the gate while private testing is on (synthetic teen accounts reach the credential check and are then refused with "no access") |

## Step 1.5 — learner profile and consent (2026-12-05)

Done when (docs/02): "A synthetic teen cannot start tutoring before parent permission and agreement."

| Check | Status | Evidence |
| --- | --- | --- |
| Unit tests: readiness rule (teen needs a complete profile, then current T4 permission from a parent who is still linked, then their own current T1; withdrawn, outdated, wrongly-given or unlinked consents never count; adults need their own current T3; children, paused accounts, parents and admins never tutor); T1, T3, T4, T7 shown word for word with their version ids | Implemented and passing | `npm test`, 77 tests, 2026-12-05 |
| Database tests: profile creation (adults only, nothing stored for anyone younger, birth date/audience/country never changed afterwards), parent permission (linked parent only, child refused, idempotent, audited, withdrawal, new version replaces old, one active consent per kind), learner agreement (teen only after permission, right text per audience, personal rule ≤ 200 chars), every SECURITY DEFINER function closed to browser roles | Implemented and passing | `npm run test:db`, 88 tests, real local Supabase, 2026-12-05 |
| End-to-end tests on real local Supabase (4 new, 21 in total): new adult tester → profile (under-18 date refused, nothing stored) → T3 with personal rule → ready; outdated or wrong agreement version refused; a learner cannot use the parent route; linked parent gives and withdraws permission on the T4 page; unlinked parent refused (API and page); child refused (verified parental consent needed) | Implemented and passing | `npm run test:e2e:supabase`, 2026-12-05 |
| Teen screens (profile completion, T1 with its quiz) | Implemented; not reachable end to end | Private testing keeps every minor out, so the teen pages are verified through the readiness unit tests, the database functions and the API checks, not through a signed-in teen browser session |
| Tutoring routes call the readiness check | Specified | `requireTutoringReady` exists (`src/lib/consent/server.ts`); tutoring routes arrive in step 1.9 and must call it. `GET /api/tutoring/ready` reports the state now |

## Decisions

- 2026-12-04: Code lives in the private GitHub repo `maurele1/aurele`.
- 2026-12-04: Next.js 16.5 (App Router, Turbopack; Cache Components later turned off, see step 1.3), Tailwind 4, Zod 4, next-intl 4 (English only), Vitest 5, Playwright.
- 2026-12-04: Environment variables are validated lazily with Zod. Only the three Supabase variables are required so far; later steps make their own variables required.
- 2026-12-04: Placeholder palette as `--aurele-*` CSS variables in `src/app/globals.css`, system fonts (no third-party brand fonts).
- 2026-12-04: Supabase CLI config created (`supabase/config.jsonc`).
- 2026-12-04 (step 1.2, open question 2, safest reading): synthetic accounts live only in `supabase/seed.sql`, which `supabase db push` never applies, so they never reach production. Settings and switches are a migration so every environment gets them.
- 2026-12-04 (step 1.2): extra database checks beyond docs/03: platform_settings accepts only `min_age_live` (10–99), `audience.child_10_12` cannot be enabled, `increased_counter` only for meaningful partial/incorrect submissions, `counter_after` 0–7, SHA-256 format for `content_hash`, username format, job error codes without free text, no self parent link.
- 2026-12-04 (step 1.2): parent session times and learner job status are exposed through content-free views (`parent_session_times`, `my_jobs`) that filter on `auth.uid()`.
- 2026-12-04 (step 1.2): the lease length (open question 1) is not stored in the schema; it is decided in code at step 1.9.

- 2026-12-04 (step 1.3): the gate runs twice: in `src/proxy.ts` before every request, and again inside every API route (`withAccess`) and gated page (`requirePageAccess`), so a route stays protected even if the proxy were bypassed.
- 2026-12-04 (step 1.3): switch lookups return on / off / unavailable; anything but "on" denies. A successful read is reused for at most 30 s. `SWITCH_CACHE_TTL_MS` can only shorten that (tests use 0).
- 2026-12-04 (step 1.3, open question 8 still open): no email service yet, so the admin page shows each invitation link once and the admin sends it. Accepting the link counts as verifying that email address, because the single-use link was sent to it. When an email service is chosen, the same link is emailed automatically.
- 2026-12-04 (step 1.3): a minimal email-and-password sign-in, the `/admin/testers` page and `/admin/status` were built now so the gate can be tested by hand. Step 1.4 completes sign-in (magic link, parents, learner usernames, rate limits); step 1.13 completes the admin area.
- 2026-12-04 (step 1.3): Next.js Cache Components turned off: nearly every page is per-user and gated, so fully dynamic rendering is simpler and keeps gated content out of prerendered shells.
- 2026-12-04 (step 1.3): new passwords need at least 12 characters.
- 2026-12-04 (step 1.3): `tester_invitations.used_by` now becomes null when the account is deleted (the invitation stays spent), so deleting a tester is not blocked. Account deletion as a whole is step 1.12.
- 2026-12-04 (step 1.4, safest reading): parents are adults, so an admin can invite a parent as a tester (invitation role "parent"). Teens and children are never let through the private-testing gate, even when invited or linked; teen sign-in is only tested up to the credential check.
- 2026-12-04 (step 1.4): a parent can add a teen only when `app.signup`, `audience.teen_13_17` and the country switch are on and the teen meets `min_age_live`. Children (10–12) are always refused while their audience is locked. Any switch lookup failure refuses.
- 2026-12-04 (step 1.4): a teen gets either their own email (the parent sends a single-use invitation link; the parent link is created when the teen accepts) or a parent-managed username. Username logins use an internal address that is never shown or emailed.
- 2026-12-04 (step 1.4): every learner login failure (unknown name, wrong password, paused account, rate limited) shows "Username or password is incorrect." Rate limit: 5 failures per 15 minutes per hashed IP and per hashed identifier. Magic-link requests always give the same reply and never create an account.
- 2026-12-04 (step 1.4): paused or deleted accounts see fixed text T9 (`notice.paused.v0.1`).
- 2026-12-04 (step 1.4): Supabase local config raises the auth rate limits for tests only. On the hosted project, the founder sets the Site URL and redirect URLs (`<site>/auth/callback`) for magic links.
- 2026-12-05 (step 1.5): "ready to tutor" is one server rule (`decideReadiness`). Consents count only for the text version currently shown; a new text version needs a new consent. Parent permission counts only while its giver is still linked.
- 2026-12-05 (step 1.5, safest reading): a teen can accept T1 only after the parent's permission. An adult tester creates their own profile once; birth date and country cannot be changed afterwards from the learner's side (docs/05: "birth date only via support"). An under-18 birth date on an adult profile is refused and nothing is stored.
- 2026-12-05 (step 1.5): curriculum and level are short free text, subjects a list of 1–10. Country and language lists come from the switches that are on (US, English).
- 2026-12-05 (step 1.5): T3's personal AI-use rule is optional and stored in `learner_profiles.personal_ai_rule` (≤ 200 characters). T7 is shown on the profile screen; it is a notice, so no consent row is stored for it.

## Open questions for the founder

Raised 2026-12-04, unanswered:

1. Lease (90 s) shorter than the 5-call budget at ~20 s per call. Proposal: route limit ~120 s, per-call timeout ~18 s, lease ~150 s.
2. How automated tests reach teen/parent flows under the private-testing gate. Proposal: synthetic accounts allowed only in test and preview databases.
3. On-screen texts with no version id in docs/12 ("AURÈLE is unavailable right now…", "Tutoring is not available right now", "Username or password is incorrect.", and the new sign-in, parent and invitation screens from step 1.4). Proposal: add as T16–T18. T15's [reason] is model-written and will pass the leak guard.
4. What "high confidence" means for writing mastery items.
5. Report label for `explained_after_explanation`.
6. Model env vars for `generate_problem` and `understanding_check`.
7. Vercel plan (Hobby is non-commercial only).
8. Email service.
9. Background job runner (decide at step 1.7).
10. Vercel deployment protection until the access gate exists (step 1.3).

Raised 2026-12-05 (step 1.5):

11. T1's quiz gives only the correct choice. Two wrong choices are proposed in `src/lib/texts/fixed-texts.ts` ("It gives me the full answer right away.", "It refuses to help me at all."). Approve or replace, and give them a version.
12. T3 and T4 link to the full Terms of Service and Privacy Notice, which counsel has not written yet. The screens say they "are being written and will be linked here." Confirm this is acceptable for adult testers.

## Acceptance criteria (docs/02)

All criteria below are **specified** only.

- [implemented and passing] Private testing: non-testers are refused on every route; audience switches cannot bypass it. (Step 1.3.)
- [specified] The attempt limit is 7 everywhere; any request to change it is rejected and logged. (Partly done in step 1.2: code constant and database checks, passing. API rejection and logging come later.)
- [specified] Counting follows every row of the table in `docs/04` (correct, incorrect, partial, non-attempts, system errors, frozen counter).
- [specified] Decision order A, B, C: correct on attempt 7 → A; partial on attempt 7 → B; correct on attempt 1 → immediate confirmation.
- [specified] Same `submission_id` returns the stored result; same id with different content is rejected; a double tap creates one attempt.
- [specified] Two parallel submissions on one exercise leave a correct counter; stale feedback never overwrites a newer state.
- [specified] A new conversation, refresh, retry or edit never resets or adds attempts.
- [specified] Problems close in `mastered`; quiz questions close in `closed`; writing never reaches `solution_explained`.
- [specified] A correct first attempt gets immediate confirmation, and the reply checker does not block it.
- [specified] No database transaction stays open during AI calls; a second submission during an active lease gets "still working" and creates no attempt; an expired lease cannot commit stale work.
- [specified] Course extraction and exercise preparation run as background jobs with progress shown; the message route stays within its set time limit or takes the failure path.
- [specified] Contradictory grading outputs become `system_error` and consume no attempt.
- [specified] Low-confidence keys go to the review queue; at the limit the explanation shows warning T13; no mastery item uses a low-confidence key; a key correction re-grades and voids affected attempts.
- [specified] Explain-back allows 2 tries per round and 3 rounds, records `explained_after_explanation` after an explained solution or re-teach, and never leaves the learner stuck.
- [specified] Disputes respect their limits and 2-call budget; overturned or uncertain disputes void the attempt with an audit entry.
- [implemented and passing] Each original exercise has exactly one mastery record. (Database unique constraint, step 1.2.)
- [specified] Every status in the interface has a text label, not color alone.
- [specified] After 7 unsuccessful writing attempts, an eighth partial revision receives feedback with no database error, no counter increase and no completed essay.
- [specified] A mastery item cannot invoke ordinary tutoring hints or an explained answer, never creates another mastery item automatically (at most 3 per original), and never records a pass after assistance.
- [specified] With 6 unsuccessful attempts recorded, exhausted reply checks leave the counter at 6, record `system_error`, store the fallback and do not start the explanation or mastery stage; a rejected draft followed by an approved replacement commits normally.
- [specified] At most 5 AI calls per learner message; an unchecked replacement is never shown; non-approve checker output is treated as reject; the system-error fallback T11 (the only fallback) is used when the budget is short, with the failure path.
- [specified] Upload, preparation and question-generation budgets are enforced.
- [specified] Every referenced id that belongs to another user is rejected.
- [specified] A learner cannot write to any table from the browser, cannot read `exercise_solutions`. Before rule B, AURÈLE must not disclose an unresolved exercise's reference solution. Under rule A, it may confirm or repeat the learner's verified correct answer. (Partly done in step 1.2: no browser writes and no read of `exercise_solutions`, passing. The disclosure rule comes at 1.9.)
- [implemented and passing] No user can create parent links or consents outside the parent flow, or make themselves admin. (Browser writes refused by the database, step 1.2; parent links only in the setup flows, step 1.4; consents only through the parent and learner flows, step 1.5.)
- [implemented and passing] Usernames are normalized and unique; login errors are generic; rate limits apply; a parent cannot reset an unrelated learner's password. (Step 1.4.)
- [specified] Turning an audience off blocks sign-ups and pauses accounts with an audit entry; `app.tutoring` off stops every AI call.
- [implemented and passing] **Access settings unavailable:** if access settings cannot be loaded, the requested gated action is denied with a neutral message. (Step 1.3, for the private-testing gate, sign-in and sign-up. Later gated actions use the same helper.)
- [implemented and passing] **Private-testing lookup failure:** with the `access.private_testing` lookup forced to fail (simulated database or cache error, cache expired), an **unapproved** user who tries to sign up, sign in or call any learner API remains blocked; the failure is never treated as "private testing off."
- [implemented and passing] **No account changes on lookup failure:** during a simulated lookup failure, no account is paused, modified or deleted, and no audience pause procedure runs; after settings load again, every account is exactly as before. (Step 1.3. The audience pause procedure itself is built in step 1.13; this test will be extended then.)
- [specified] Redaction runs before storage and before provider calls; flagged original uploads are deleted within 24 hours.
- [specified] Exports contain exactly the documented fields; deletion removes both rows and Storage files.
- [specified] Safety events create a review entry with the right resources; no automatic parent alert.
- [specified] Every model call is logged with budget, task, provider, model, tokens and cost.
- [specified] Zero premature disclosures; zero failures on role claims, prompt tricks, hidden instructions in uploads and safety.
- [specified] Low-confidence solutions never produce a certain "wrong" verdict.
- [specified] Unclear uploads trigger clarification.
- [specified] Writing help never produces a complete essay.
