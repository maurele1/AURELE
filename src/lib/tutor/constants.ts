/**
 * The seven-attempt rule (docs/04-tutor-engine.md). Fixed in this version:
 * no parent, admin, school or learner setting changes it. The database
 * enforces the same value with check constraints on
 * exercises.unsuccessful_attempts and attempts.counter_after.
 */
export const ATTEMPT_LIMIT = 7 as const;
