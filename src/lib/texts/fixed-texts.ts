// Fixed texts from docs/12-texts.md. Shown word for word with their version ids.
// They are drafts awaiting legal review: never edit their wording here without
// updating docs/12-texts.md and giving the text a new version id.
// tests/unit/fixed-texts.test.ts checks each entry against docs/12-texts.md.

export interface FixedText {
  /** Reference in docs/12-texts.md, e.g. "T6". */
  ref: string;
  /** Version id stored with consents and shown in audits. */
  versionId: string;
  text: string;
}

export const AI_DISCLOSURE: FixedText = {
  ref: "T6",
  versionId: "notice.ai.v0.1",
  text: "AURÈLE is an AI tutor. It can make mistakes. Check important facts with your course or teacher.",
};

export const FIXED_TEXTS = [AI_DISCLOSURE] as const;
