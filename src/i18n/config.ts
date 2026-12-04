// Milestone 1 ships US English only. Other languages are added here once their
// tutoring is verified (docs/11-later-milestones.md, "Additional language").
export const SUPPORTED_LOCALES = ["en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
