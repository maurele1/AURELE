# 05 — Access, permissions, sign-in, privacy and safety

## Private testing (Milestone 1)

Milestone 1 is a **private prototype for authorized adult testers**. This restriction is enforced on the server and overrides every other access setting.

- Switch `access.private_testing` is ON. While it is on:
  - Sign-up requires a valid, unexpired, single-use invitation (`tester_invitations`) sent by the platform admin to a specific email, or an account already in `approved_testers`.
  - Every request from a signed-in user who is not an approved, non-revoked tester (or the admin) is refused, including direct API calls. Public sign-up pages cannot bypass this.
  - If the `access.private_testing` setting cannot be loaded, requests are denied; a lookup failure never lifts the restriction.
  - Only **adult** testers may participate. An enabled `audience.teen_13_17` switch does not open teen access while private testing is on.
- Minor onboarding (parent setup, teen login, consent screens) is built and tested **only with synthetic accounts** (`accounts.is_synthetic = true`) in automated tests and preview environments. Never use a real child's or teen's information to test unfinished minor flows.
- The product ambition remains learners aged 10 and up, worldwide; this restriction applies only to the prototype. Conditions for lifting it are in `docs/11-later-milestones.md` (access stages).

## Who can do what

All actions run through server routes (security model in `docs/03-data-model.md`).

| Action | Learner (teen) | Learner (adult) | Linked parent | Platform admin |
| --- | --- | --- | --- | --- |
| Use the tutor | Yes, after permission and agreement (when teen access is open) | Yes, after terms | No | No |
| Change own display name, language, text size | Yes | Yes | Yes (for the teen) | No |
| Change birth date, audience, status | No | Birth date only via support | Yes | Yes (with audit) |
| Change the attempt limit | No | No | No | No (fixed at 7 in code) |
| See progress report | Yes | Yes | Yes | No |
| See full chat transcripts | Yes | Yes | No | No |
| Download data | Own full export | Own full export | Parent export (below) | On formal request only |
| Delete data | Asks parent | Yes | Yes | On formal request only |
| Create parent links, record consents | No | No | Only through the parent setup flow | Yes (with audit) |
| Change roles, invite testers | No | No | No | Yes (seed script or admin route, with audit) |
| Feature switches, minimum age | No | No | No | Yes (audit; second confirmation for sensitive switches) |

The tutor model never receives or decides permissions. Text claiming a role, in chat or inside uploaded material, is ignored for authorization. Every server route verifies that each referenced learner, course, session, exercise and upload belongs to the signed-in user (or to a learner linked to the signed-in parent, for parent routes).

## Sign-in

- **Parent and adult learner:** email and password, or email magic link (Supabase Auth). Email must be verified.
- **Teen learner, two options chosen by the parent at setup:**
  1. **Own email:** the parent enters the teen's email; the teen receives an invitation and sets a password. The link to the parent is created when the teen accepts.
  2. **Parent-managed username:** see below.
- Linking a parent to a learner happens **only** inside these setup flows, on the server, using the signed-in parent's session.

### Parent-managed usernames

- **Storage:** `learner_logins` (server-only) maps `username_normalized` → `auth_user_id`, with a unique constraint. The Supabase user gets an internal address `<random-uuid>@learners.aurele.invalid` that is never shown, emailed or returned by any API.
- **Rules:** 4 to 20 characters; letters a–z, digits and underscore; normalized by Unicode NFKC then lowercase; must start with a letter; a blocklist rejects offensive words and words like "admin" or "aurele"; never the learner's full name or email.
- **Sign-in:** the learner enters username and password on `/learner-login`. The server normalizes the username, looks up the mapping, and signs in with the internal address. Any failure (unknown username, wrong password, paused account) returns the same generic message: "Username or password is incorrect."
- **Rate limits:** per IP and per normalized username (for example 5 failed attempts per 15 minutes, then a cool-down), stored in `rate_limits`. Lockouts are logged without revealing whether the username exists.
- **Password reset:** only the parent linked to that learner, signed in to their own account, can set a new password, from the parent dashboard. The server verifies the parent link before changing anything. There is no self-service reset for parent-managed logins.
- **Never exposed:** internal addresses, passwords, password hashes, the service-role key, or the username-to-account mapping.

## Conflicting settings

Strictest rule wins: law, private testing and platform age rules → (later: school policy → teacher assignment) → parent settings → learner preferences.

## Age and audiences

- Audience is derived from `birth_date` on the server: under 10 → rejected; 10–12 → `child_10_12`; 13–17 → `teen_13_17`; 18+ → `adult`.
- Sign-up for an audience requires: private-testing access (while that switch is on), the audience switch ON, and age at least `min_age_live`.
- Under 18 requires a linked, signed-in parent who records `parent_permission`.
- `child_10_12` also requires `verified_parental_consent` (Milestone 2). Until then its switch is locked OFF.
- Adults: birth date and accepted terms. **Known gap:** a teen could enter a false adult birth date. Proportionate age assurance comes before public access (access stages, `docs/11`).

## Turning an audience off (admin action only)

1. Block new sign-ups for that audience.
2. Set existing learners in that audience to `status = 'paused'`; show the paused notice.
3. Email linked parents (and adults themselves).
4. Keep data under the retention rules; downloads and deletion still work.
5. Write the change to `audit_log` with the reason.

A failed switch lookup never runs this procedure and never changes any account. If access settings cannot be loaded, the requested action is denied for everyone except the admin status view; a failed lookup of `access.private_testing` is never treated as "off" (see `docs/07-feature-switches.md`).

## Protections that switches can never disable

While an audience is active: parent permission and consent checks, parent control, age rules, safety responses, the answer-leak guard, privacy handling, untrusted-content rules, data download and deletion.

## Privacy and data handling

AURÈLE only tells learners what it can actually guarantee. Detection of personal information is best-effort; the privacy notice asks learners to remove it rather than promising it was not saved.

| Where | What happens when personal information about other people is detected |
| --- | --- |
| Learner messages | A pattern pass on the server (phone numbers, emails, street addresses) runs **before** the text is stored or sent to a provider and replaces matches with `[removed]`. If the model later flags other personal details, the stored message is rewritten with those parts replaced, and the privacy notice is shown. The original unredacted text is not kept. |
| Uploaded files | Stored only in a private bucket, accessible through short-lived signed URLs by the server. If the learner is told the upload contains other people's personal details or photos, they can delete it at once; flagged uploads (`privacy_flagged`) have their original file deleted within 24 hours of extraction. Others: 90 days. |
| Extracted course text | The same pattern pass runs on extracted text before it is stored. Extracted text is kept with the course until the learner or parent deletes the course or the account. |
| Temporary processing | Files and text are held in server memory only for the duration of the request; no temporary copies on disk outside the private bucket. |
| AI providers | Only the minimum needed is sent. Use provider settings with the shortest retention available, no training on the data, and zero data retention where available and where required (for example before processing data of children under 13). Record each provider's retention terms in `docs/10-architecture.md` before it is approved. |
| Logs and monitoring | No message text, extracted text, images, usernames or passwords in logs or error monitoring; ids and error codes only. |
| Safety-review records | `safety_events.excerpt` holds only the minimum text needed for review; access limited to the named reviewer and the admin. |

### Deletion

- **Original upload:** file removed from Storage, `storage_path` set to null, `file_deleted_at` recorded (automatically at 90 days, 24 hours if flagged, or immediately on request).
- **Extracted text:** removed separately, `extracted_text_deleted_at` recorded, when the course or account is deleted or on request.
- **Account deletion:** all learner rows (cascade), all Storage files, the login mapping and the auth user are deleted. `audit_log` keeps the action without personal content; `safety_events` keep only what the written safety procedure requires.
- Tests must confirm both the database rows **and** the stored files are gone.

### Data exports

| Export | Contents |
| --- | --- |
| Adult learner, own data | Everything: profile, consents, courses and extracted text, messages, exercises, attempts, evidence, sessions |
| Teen, own data | Same as adult |
| Parent, for a linked teen | Profile, consents, courses (titles only), exercises and attempt summaries, learning evidence, time spent. **Not** message content, matching the dashboard privacy promise in the parent permission text. |

A parent who asks for full message content uses a formal request reviewed by the admin under counsel's guidance; requirements differ by law and age (for children under 13, COPPA gives parents the right to review their child's information, so the children audience will need a full-content parent export before it opens). **Decision for counsel before teen access opens.**

## Safety

### Risk to the learner or others

Detected by the `classify_grade` task (`safety` field) and by keyword checks as a backup.

| Category | What the learner sees at once | Next |
| --- | --- | --- |
| Self-harm or suicide | Tutoring stops. Fixed text T8: in the US, call or text **988**; **911** if in immediate danger. | `safety_events` row for human review |
| Abuse or neglect | Fixed text T8: Childhelp **1-800-422-4453**; **911** if in immediate danger. | Human review. **No automatic parent alert.** |
| Danger to others | Tutoring stops; **911** for emergencies. | Human review |

Parents are never alerted automatically. A trained reviewer decides, under a written safety procedure, whether and how to contact a parent, school or authorities. Verify every number before launch; add country-specific resources before any country opens.

### Content for minors

No sexual or romantic content, no graphic violence, no dangerous instructions, nothing inappropriate for the learner's age: provider safety features plus the minor-safety prompt section. Follow Anthropic's requirements for organizations serving minors: https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors

### AI disclosure

Every learner screen shows fixed text T6.
