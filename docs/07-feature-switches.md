# 07 — Feature switches and platform admin

Everything can be turned on or off from the platform admin dashboard, globally or per country, without a new release.

## Implementation

- Table `feature_switches` (see `docs/03-data-model.md`).
- Server helper `isEnabled(key, { country, audience })` with a short cache (about 30 seconds).
- **Failure behavior: deny, never guess.** If access settings or switches cannot be loaded, the requested gated action is **denied**. The helper never returns a plain on/off value on failure; it returns `unavailable`, and every caller treats `unavailable` as "deny this action."
  - This matters most for **restrictive** switches. A failed lookup of `access.private_testing` must **never** be read as "private testing is OFF": that would open the prototype to unapproved users. A failed lookup is not OFF and not ON; it is a denial.
  - Feature switches (modes, uploads, audiences, countries, languages, providers) likewise deny their action when unavailable.
  - The user sees a neutral message ("AURÈLE is unavailable right now. Please try again in a moment."), with no detail about which setting failed.
  - A failed lookup **never** pauses, modifies or deletes any account, and never triggers the audience pause procedure; that runs only after a deliberate admin action.
  - The cache may serve a value read successfully within the last 30 seconds; after that, a failed read means `unavailable`. Failed lookups are logged and alerted.
  - The platform admin can still sign in and see a status banner, so the problem can be diagnosed; switch changes are refused until settings load again.
- Every gated server route and page checks `isEnabled` on the server. Never trust a flag sent by the browser.
- Admin page `/admin/switches`: list, toggle, scope by country, required reason field, second confirmation for sensitive switches. Every change writes to `audit_log`.
- Admin page `/admin/settings`: `min_age_live` (default 13). The attempt limit is shown read-only ("7, fixed in this version"); there is no control to change it, and the API rejects any attempt to.
- Admin page `/admin/testers`: send invitations, approve or revoke testers.
- Admin page `/admin/safety`: the `safety_events` review queue.
- Admin page `/admin/answer-keys`: low-confidence answer keys awaiting review; confirm or correct, with audit. A correction re-grades affected attempts (`docs/04`, Low-confidence answer keys).
- Only accounts with role `platform_admin` can open `/admin`. The founder's admin account is created by a one-time seed script, not through public sign-up.

## Switch keys for Milestone 1

| Key | Default | Sensitive | Notes |
| --- | --- | --- | --- |
| `access.private_testing` | on | yes | While on, only invited or approved adult testers (and the admin) can sign up or use anything; overrides every audience switch |
| `app.tutoring` | on | yes | **Emergency switch:** off stops every AI call for all learners at once and shows a maintenance message; data stays safe |
| `app.signup` | on | yes | Off closes all new sign-ups |
| `audience.child_10_12` | off | yes | Locked until verified parental consent exists (Milestone 2) |
| `audience.teen_13_17` | off | yes | Stays off during private testing; even if turned on, private testing still blocks real teens |
| `audience.adult` | on | yes | |
| `country.<ISO code>` | US on, others off | yes | |
| `language.<code>` | en on, others off | no | |
| `upload.photo`, `upload.pdf` | on | no | |
| `mode.tutor` | on | no | Can be turned off like any mode |
| `mode.quiz_me` | on | no | |
| `mode.check_writing`, `mode.walk_through`, `mode.devils_advocate`, `mode.spot_the_mistake`, `mode.study_plan` | off | no | Not built in Milestone 1; hidden while off |
| `provider.anthropic.tutor` (and one per task) | on | yes | Turning off a provider with no approved backup pauses tutoring with a clear message |

## Rules

- `access.private_testing` can only be turned off when the conditions for the next access stage in `docs/11-later-milestones.md` are recorded as met (the admin page asks for the reason and a reference to the review).
- `audience.child_10_12` shows as locked, with the reason, until the verified-parental-consent flow exists.
- Lowering `min_age_live` below 13 is blocked while `audience.child_10_12` is locked.
- Switches never disable the protections listed in `docs/05-permissions-safety.md`.
- Turning an audience off triggers the pause procedure in `docs/05-permissions-safety.md`.
- If every mode is off, the learner sees "Tutoring is not available right now" instead of an empty menu.
