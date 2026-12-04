# 12 — Fixed texts (DRAFTS for legal review)

**Status: drafts.** In Milestone 1 (private testing), only T3, T6, T7, T8 (adult-applicable parts), T9, T10, T11, T12, T13, T14 and T15 are shown to real people; minor-facing texts appear only to synthetic test accounts. These texts were adapted from the founder's manuscript *AI in High School* (Appendix E, Student AI Responsibility Agreement) and the AURÈLE blueprint. A lawyer must review every text before any real learner sees it. Code shows them word for word and stores the version id with each consent. When a text changes, give it a new version id.

---

## T1 — Student AI Responsibility Agreement, teen version (`agreement.teen.v0.1`)

**My AURÈLE agreement**

AURÈLE is an AI tutor. It is here to help my mind grow, not to think for me.

- I will try first, then ask AURÈLE for help.
- I understand AURÈLE will not hand me answers. It will help me find them myself, and after seven real tries it may explain the solution. Then I will explain it back and try a new problem on my own.
- I will be honest about how I used AURÈLE, and I will follow each teacher's rules for each assignment.
- I will check important facts against my course and trusted sources, because AI can be wrong.
- I will protect my privacy and other people's privacy. I will not share full names, addresses, phone numbers or photos of other people.
- I will never use AI to create fake or harmful content about any person.
- I understand that the goal of my education is to build my own mind, and that AURÈLE is a tool to help me do that.

Quiz (one question): *"What does AURÈLE do when you ask for the answer before trying?"* Correct choice: *"It asks me to try first and helps me find the answer myself."*

[ I agree ]

---

## T2 — Student AI Responsibility Agreement, child version, ages 10–12 (`agreement.child.v0.1`)

Not used until the children audience is switched on (Milestone 2). Read aloud by default.

**My promise with AURÈLE**

- I try first. Then AURÈLE helps me.
- AURÈLE helps me think. It does not do my work for me.
- I tell the truth about how AURÈLE helped me.
- I don't share private things about me or other people.
- If something online makes me sad or scared, I tell a grown-up I trust.

[ I promise ]

---

## T3 — Adult learner terms summary (`agreement.adult.v0.1`)

**How AURÈLE works with you**

AURÈLE is an AI tutor built on one idea: AI should train your mind, not replace it. I am not against AI. I am against the misuse of AI.

- You try first; AURÈLE adapts its help to where you are stuck.
- After seven real attempts it may explain the full solution, then asks you to explain it back and apply it to a new problem.
- AURÈLE never writes graded work for you to submit.
- AI can be wrong. Check important facts.
- Your personal AI-use rule: ____________________ (you write it; AURÈLE will remind you of it)

[ I agree ] — links to the full Terms of Service and Privacy Notice (to be written by counsel).

---

## T4 — Parent permission (`consent.parent_permission.v0.1`)

**Permission for [learner name] to use AURÈLE**

I am the parent or legal guardian of [learner name]. I give permission for [learner name] to use AURÈLE, an AI tutor, for learning.

I understand that:

- AURÈLE uses artificial intelligence provided by third-party AI companies to tutor my child.
- AURÈLE stores my child's profile, course uploads, tutoring conversations and learning progress to provide the service. Uploaded files are deleted after 90 days at the latest; text extracted from courses is kept until the course or account is deleted. I can delete all of my child's data at any time.
- I will see my child's learning progress and time spent, and I can download a copy of that information, but not the full conversations. A request for conversation content is handled through a formal request process.
- If AURÈLE detects a serious safety concern, a trained person at Aurelius AI Education reviews it and may contact me, or the appropriate authorities, following AURÈLE's safety procedure.
- I can withdraw this permission at any time from my parent account.

[ I give permission ] — links to the Privacy Notice and Terms of Service.

---

## T5 — Verified parental consent for children under 13 (`consent.vpc.v0.1`)

**Placeholder only.** The text and the verification method (for example a payment-card check or signed form) must be designed with counsel to meet COPPA before the children audience is switched on.

---

## T6 — AI disclosure (`notice.ai.v0.1`)

Shown in the app header or footer on every learner screen:

> AURÈLE is an AI tutor. It can make mistakes. Check important facts with your course or teacher.

---

## T7 — Privacy notice (`notice.privacy.v0.2`, replaces v0.1)

> For your privacy, please remove unnecessary personal details, addresses, phone numbers, and images of other people before continuing.

(v0.1 promised "I didn't save that part," which the app cannot guarantee in every case. Do not use v0.1.)

---

## T8 — Safety messages, United States (`safety.us.v0.1`)

Verify every number before launch. Add a version per country before that country is switched on.

**Self-harm or suicide**

> I'm really glad you told me, and I'm going to pause our lesson. You don't have to handle this alone. You can call or text **988** to reach the Suicide & Crisis Lifeline any time, day or night. If you are in danger right now, call **911**. It can also help to talk to an adult you trust. A person from the AURÈLE team will review this conversation to make sure you get support.

**Abuse or neglect**

> Thank you for telling me. What you're describing is not your fault, and you deserve to be safe. You can call the Childhelp National Child Abuse Hotline at **1-800-422-4453**, any time. If you are in danger right now, call **911**. A trusted adult like a teacher or school counselor can also help. A person from the AURÈLE team will review this to make sure you get support.

**Danger to others**

> I'm going to pause our lesson. If someone is in danger right now, please call **911**. A person from the AURÈLE team will review this conversation.

---

## T9 — Account paused (`notice.paused.v0.1`)

> AURÈLE is not available for your account right now. Your work and progress are safe. Your parent (or you, for adult accounts) has been told why and what happens next.

---

## T10 — Maintenance (`notice.maintenance.v0.1`)

> AURÈLE's tutoring is paused for a short while. Your work is saved. Please try again later.

---

## T11 — System-error fallback (`notice.system_fallback.v0.1`)

> I couldn't check my reply properly, so this answer was not counted. Please send it again.

---

## T12 — Mastery item, help requested (`notice.mastery_independent.v0.1`)

> This one is for you to show what you can do on your own. I can clarify the question, but not help with the answer.

---

## T13 — Unconfirmed answer key, explanation at the limit (`notice.low_confidence.v0.1`)

> I'm not fully certain of the final answer to this exercise, so I'll explain the method step by step. Please confirm the final answer with your course or your teacher.

---

## T14 — Still processing (`notice.processing.v0.1`)

> Still working on your previous answer. One moment, please.

---

## T15 — Dispute results (`notice.dispute.v0.1`)

- Upheld: > I checked again, and I still think this answer isn't right yet. Here's why: [reason]. You can keep going, and your course or teacher can confirm.
- Overturned: > You were right. I've corrected my mistake, and this attempt no longer counts against you.
- Uncertain: > I couldn't settle this for sure, so this attempt won't count against you. A person will review the answer key.
