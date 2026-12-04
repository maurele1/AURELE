import { PAUSED_NOTICE } from "@/lib/texts/fixed-texts";
import type { DenyReason } from "./decide";

// Neutral texts for denied requests. They never say which setting failed or
// whether an email or account exists. The "unavailable" sentence is quoted from
// docs/07-feature-switches.md. (Proposed as a versioned fixed text, open question 3.)
export const DENY_MESSAGES: Record<DenyReason, string> = {
  unavailable: "AURÈLE is unavailable right now. Please try again in a moment.",
  not_signed_in: "Please sign in to continue.",
  not_invited: "AURÈLE is in private testing. This account does not have access.",
  paused: PAUSED_NOTICE.text, // fixed text T9
};

export const DENY_STATUS: Record<DenyReason, number> = {
  unavailable: 503,
  not_signed_in: 401,
  not_invited: 403,
  paused: 403,
};
