// On-screen texts for profile and consent errors. Not legal texts (those come
// from docs/12 through fixed-texts.ts); awaiting version ids (open question 3).
export const CONSENT_MESSAGES = {
  unavailable: "AURÈLE is unavailable right now. Please try again in a moment.",
  invalid: "Please check the highlighted answers and try again.",
  adultOnly: "The private test is for adults (18 and over) only.",
  invalidDate: "Please enter a real birth date.",
  country: "AURÈLE is not open in this country yet.",
  language: "This language is not available yet.",
  closed: "AURÈLE is not open for new learners right now.",
  needsProfile: "Please complete your profile first.",
  needsParentPermission: "Your parent needs to give permission first.",
  quiz: "That's not quite it. Read the agreement again and choose another answer.",
  outdated: "This text has changed. Please reload the page and read it again.",
  notAllowed: "This action is not available for this account.",
  notLinked: "You can only do this for a learner linked to your account.",
  vpcRequired: "Learners under 13 need a verified parental consent that is not available yet.",
} as const;
