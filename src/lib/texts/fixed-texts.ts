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

export const PAUSED_NOTICE: FixedText = {
  ref: "T9",
  versionId: "notice.paused.v0.1",
  text: "AURÈLE is not available for your account right now. Your work and progress are safe. Your parent (or you, for adult accounts) has been told why and what happens next.",
};


// Longer fixed texts (agreements and permission). Each piece is a line of
// docs/12-texts.md, kept word for word; "[learner name]" is filled in at render.
export interface FixedDocument {
  ref: string;
  versionId: string;
  /** The bold heading line, without the asterisks. */
  title: string;
  paragraphs: readonly string[];
  bullets: readonly string[];
  /** The button label, without the brackets. */
  button: string;
}

export const TEEN_AGREEMENT: FixedDocument & {
  quiz: { question: string; correct: string; proposedWrongChoices: readonly string[] };
} = {
  ref: "T1",
  versionId: "agreement.teen.v0.1",
  title: "My AURÈLE agreement",
  paragraphs: ["AURÈLE is an AI tutor. It is here to help my mind grow, not to think for me."],
  bullets: [
    "I will try first, then ask AURÈLE for help.",
    "I understand AURÈLE will not hand me answers. It will help me find them myself, and after seven real tries it may explain the solution. Then I will explain it back and try a new problem on my own.",
    "I will be honest about how I used AURÈLE, and I will follow each teacher's rules for each assignment.",
    "I will check important facts against my course and trusted sources, because AI can be wrong.",
    "I will protect my privacy and other people's privacy. I will not share full names, addresses, phone numbers or photos of other people.",
    "I will never use AI to create fake or harmful content about any person.",
    "I understand that the goal of my education is to build my own mind, and that AURÈLE is a tool to help me do that.",
  ],
  button: "I agree",
  quiz: {
    question: "What does AURÈLE do when you ask for the answer before trying?",
    correct: "It asks me to try first and helps me find the answer myself.",
    // docs/12 gives only the correct choice. These two are PROPOSALS awaiting
    // the founder's approval (open question in PROGRESS.md); shown only to
    // synthetic teen accounts during private testing.
    proposedWrongChoices: ["It gives me the full answer right away.", "It refuses to help me at all."],
  },
};

export const ADULT_TERMS: FixedDocument & { personalRule: { label: string; hint: string } } = {
  ref: "T3",
  versionId: "agreement.adult.v0.1",
  title: "How AURÈLE works with you",
  paragraphs: [
    "AURÈLE is an AI tutor built on one idea: AI should train your mind, not replace it. I am not against AI. I am against the misuse of AI.",
  ],
  bullets: [
    "You try first; AURÈLE adapts its help to where you are stuck.",
    "After seven real attempts it may explain the full solution, then asks you to explain it back and apply it to a new problem.",
    "AURÈLE never writes graded work for you to submit.",
    "AI can be wrong. Check important facts.",
  ],
  button: "I agree",
  // From the line "Your personal AI-use rule: ____ (you write it; AURÈLE will remind you of it)".
  personalRule: { label: "Your personal AI-use rule", hint: "(you write it; AURÈLE will remind you of it)" },
};

export const PARENT_PERMISSION: FixedDocument = {
  ref: "T4",
  versionId: "consent.parent_permission.v0.1",
  title: "Permission for [learner name] to use AURÈLE",
  paragraphs: [
    "I am the parent or legal guardian of [learner name]. I give permission for [learner name] to use AURÈLE, an AI tutor, for learning.",
    "I understand that:",
  ],
  bullets: [
    "AURÈLE uses artificial intelligence provided by third-party AI companies to tutor my child.",
    "AURÈLE stores my child's profile, course uploads, tutoring conversations and learning progress to provide the service. Uploaded files are deleted after 90 days at the latest; text extracted from courses is kept until the course or account is deleted. I can delete all of my child's data at any time.",
    "I will see my child's learning progress and time spent, and I can download a copy of that information, but not the full conversations. A request for conversation content is handled through a formal request process.",
    "If AURÈLE detects a serious safety concern, a trained person at Aurelius AI Education reviews it and may contact me, or the appropriate authorities, following AURÈLE's safety procedure.",
    "I can withdraw this permission at any time from my parent account.",
  ],
  button: "I give permission",
};

export const PRIVACY_NOTICE: FixedText = {
  ref: "T7",
  versionId: "notice.privacy.v0.2",
  text: "For your privacy, please remove unnecessary personal details, addresses, phone numbers, and images of other people before continuing.",
};

export const FIXED_DOCUMENTS = [TEEN_AGREEMENT, ADULT_TERMS, PARENT_PERMISSION] as const;

/** Fills "[learner name]" in T4. */
export function fillLearnerName(text: string, name: string): string {
  return text.replaceAll("[learner name]", name);
}
export const FIXED_TEXTS = [AI_DISCLOSURE, PAUSED_NOTICE, PRIVACY_NOTICE] as const;
