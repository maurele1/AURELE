# 11 — Product ambition, access stages and later milestones

## The product AURÈLE is building toward

- Learners aged **10 and up**: children, teens, college and university students, adult learners.
- **Worldwide**, in many countries.
- **Broad multilingual** tutoring and interface.
- Personalized tutoring across subjects, curricula and levels.

Milestone 1 (US, English, private testing with adult testers) is a **temporary development stage**, not the product's scope. Design every part so the goals above can be switched on later without rebuilding.

## Access stages and the conditions to open each

Each stage opens only when every condition is met and recorded (reason and evidence in the admin audit log).

| Stage | Opens | Conditions |
| --- | --- | --- |
| 0. Private testing (Milestone 1) | Invited adult testers, US, English | Milestone 1 acceptance criteria and deterministic tests pass |
| 1. Teen access (13–17) | Real teens with parent permission, in approved countries | Security and privacy review by an experienced engineer; legal review of consent, terms, privacy notice, exports and retention; written safety procedure with a named, trained reviewer; proportionate adult age assurance; model evaluation passes; pilot plan approved |
| 2. Children 10–12 | Real children with verified parental consent | All of stage 1, plus a COPPA-compliant verified-parental-consent flow reviewed by counsel; full-content parent export; zero data retention with every provider that processes their data; child-specific evaluation scenarios pass; child-specific content and read-aloud defaults |
| Additional country | Learners in that country | Local legal review (privacy, minors, education rules); local crisis resources in the safety texts; at least one approved provider available there; payment methods if paid |
| Additional language | Interface and tutoring in that language | Interface translated **and** tutoring verified: teaching accuracy, age-appropriate vocabulary, accessibility and safety, checked by fluent reviewers with language-specific evaluation scenarios. A translated interface alone does not make a language "supported." |
| Additional curriculum or exam system | Curriculum-aligned tutoring | Curriculum mapped (topics, levels, exam formats); reviewed sample exercises and evaluation scenarios by a teacher of that curriculum |
| Additional AI provider | Use for a given task, audience and country | Data-handling and retention terms recorded and acceptable for the audience (zero data retention where required); contract term of no training on student data; evaluation set passes for that task |

## Later milestones

| Milestone | Scope |
| --- | --- |
| 2. Safety and quality | Full evaluation set; verified parental consent flow (for stage 2); notifications (blueprint 10.2); recall checks; second approved provider; cost dashboard; adult age assurance (for stage 1) |
| 3. Educator classes | Educator accounts; classes and rosters; assignments in three AI modes; locked assessments; teacher dashboard |
| 4. Subscriptions and payments | Plans, add-ons, promo codes from the founder's books; Payment Gateway with Stripe first; usage limits per plan |
| Review gate | Security and privacy review; legal review (conditions for stage 1) |
| 5. Pilot | 8–12 weeks with one or two schools plus families; before/after scorecard |
| 6. Reach | Native apps; voice; recorded oral defense; more languages, countries and curricula through the conditions above; mobile money |
| 7. Institutions | Admin console; single sign-on; LMS sync; Educator Academy; certification |

## Design implications now

- `organization_id` columns exist (nullable) for schools.
- All interface text goes through the translation layer; tutoring language is a learner setting.
- Country, curriculum, level and language are stored for every learner from day one.
- Providers connect only through the Model Gateway; payments will connect only through a Payment Gateway.
