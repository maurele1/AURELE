# 01 — Product overview

Source: AURÈLE — Product and Technical Blueprint (founder's document). This file is the short version for building.

## Product ambition vs this prototype

AURÈLE is built for learners aged 10 and up, worldwide, in many languages, across subjects and curricula. Milestone 1 is a temporary stage: a **private prototype in US English for invited adult testers**. Minor flows are built and tested with synthetic accounts only. Conditions for opening teens, children, countries, languages, curricula and providers are in `docs/11-later-milestones.md`.

## Users

| Account | Milestone 1? | Notes |
| --- | --- | --- |
| Adult learner (18+) | Yes: invited testers only | Invitation, birth date, terms |
| Parent | Built; tested with synthetic accounts | Creates and controls accounts for learners under 18 |
| Teen learner (13–17) | Built; tested with synthetic accounts; switched OFF | Opens at access stage 1 |
| Child learner (10–12) | Built; switched OFF and locked | Needs verified parental consent (access stage 2) |
| Educator, institution admin | No | Milestones 3 and 7 |
| Platform admin (founder) | Minimal | Feature switches and minimum-age setting only |

## The learning journey (Milestone 1)

Setup → authorization and consent → course upload → understanding check → guided exercise → seven-attempt tracking → independent mastery check → simple progress report.

## The method (Yetgang Method), in one paragraph

Think first: the learner attempts before receiving solution-specific help. The tutor adapts help to the learner's actual difficulty. After seven meaningful unsuccessful attempts (a fixed number in this version) it may give an explained solution, then requires the learner to explain the method back and solve a new problem alone. Definitions, prerequisites and clarification are always available and never count against the learner. Reports show evidence of learning, never accusations.

## Learning evidence (reports)

Per topic, the report shows which of these the learner reached:

1. Needed substantial support
2. Completed with guidance
3. Explained the method independently
4. Applied the concept to a new problem
5. Recalled the concept later (Milestone 2: recall checks)

Never present any automated observation as proof of cheating, dishonesty, cognitive decline or psychological harm.

## Languages and countries

Milestone 1: US, English interface and tutoring. All user-facing text goes through a translation layer (for example `next-intl`) so other languages can be added without code changes; a language is called supported only after its tutoring is verified (`docs/11`). Store each learner's country, curriculum, level and preferred language from day one.
