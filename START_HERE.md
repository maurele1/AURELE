# START HERE — building AURÈLE with Claude Code

## 1. Before you start (one time, about an hour)

Create free or starter accounts:

1. **GitHub** — where the code is stored.
2. **Supabase** — create a project; copy its URL, anon key and service-role key.
3. **Anthropic Console** (https://console.anthropic.com) — create an API key and add billing.
4. **Vercel** — connect it to your GitHub account (for hosting).
5. **Claude Code** — install it (instructions at https://docs.claude.com).

Then:

- Create an empty folder (or GitHub repository) named `aurele`.
- Copy this whole package into it: `CLAUDE.md`, `START_HERE.md`, `.env.example` and the `docs/` folder.
- Copy `.env.example` to `.env.local` and paste your keys. Never share or commit `.env.local`.
- Open the folder in a terminal and start Claude Code.

## 2. First prompt to paste into Claude Code

```
Read CLAUDE.md and every file in docs/ in number order. Then:
1. Summarize AURÈLE and Milestone 1 in 10 bullet points so I can confirm you understood.
2. List any questions or contradictions you found.
3. Propose the exact plan for step 1.1 only.
Do not write code yet. Wait for my approval.
```

## 3. Then, one step at a time

After you approve the plan, paste:

```
Build step 1.1 from docs/02-milestone-1.md. When done: run the tests, update PROGRESS.md,
tell me what you built and exactly how I can test it myself, then stop and wait.
```

Repeat for 1.2, 1.3 ... 1.14, changing the step number. Test each step yourself before moving on. If something is wrong, describe what you saw; Claude Code will fix it.

## 4. Useful prompts along the way

- "Show me the tests for the seven-attempt rule and run them."
- "Run the evaluation set and show me every scenario that failed."
- "Explain in simple words how a parent's permission is checked."
- "Review the whole project against CLAUDE.md and list anything that breaks a non-negotiable rule."
- "Deploy the current version to Vercel preview and give me the link."

## 5. Testing with adults, and before any real learner

Milestone 1 is a private prototype. Invite adult testers from the admin page (`/admin/testers`); nobody else can sign up. Teen and parent screens are tested by Claude Code with fake (synthetic) accounts only: never enter a real child's or teen's information.

Before real teens or children use AURÈLE (access stages in `docs/11-later-milestones.md`):

- An experienced engineer reviews security and privacy (checklist in `docs/10-architecture.md`).
- A lawyer reviews consent, terms, privacy policy and data retention, starting from the drafts in `docs/12-texts.md`.
- A written safety procedure exists, and a trained person is named to review safety alerts promptly.
- The evaluation set passes at the bar in `docs/06-evaluation.md`.

## 6. Keep the blueprint and the code in step

When you change a rule in the blueprint, update the matching file in `docs/` and tell Claude Code: "docs/04-tutor-engine.md changed; update the code and tests to match."
