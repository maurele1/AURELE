import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ADULT_TERMS, FIXED_DOCUMENTS, FIXED_TEXTS, fillLearnerName, PARENT_PERMISSION, TEEN_AGREEMENT } from "@/lib/texts/fixed-texts";

// CLAUDE.md rule 12: fixed texts are shown word for word from docs/12-texts.md.
const doc = readFileSync(join(process.cwd(), "docs/12-texts.md"), "utf8");

function section(ref: string): string {
  const start = doc.indexOf(`## ${ref} `);
  if (start < 0) throw new Error(`${ref} not found in docs/12-texts.md`);
  const end = doc.indexOf("\n## ", start + 1);
  return doc.slice(start, end < 0 ? undefined : end);
}

describe("fixed texts match docs/12-texts.md", () => {
  for (const t of FIXED_TEXTS) {
    it(`${t.ref} (${t.versionId}) is word for word and has the right version id`, () => {
      const s = section(t.ref);
      expect(s.split("\n")[0]).toContain(`\`${t.versionId}\``);
      const quoted = s
        .split("\n")
        .filter((l) => l.startsWith("> "))
        .map((l) => l.slice(2).trim());
      expect(quoted).toContain(t.text);
    });
  }
});

describe("agreements and parent permission match docs/12-texts.md line by line", () => {
  for (const d of FIXED_DOCUMENTS) {
    it(`${d.ref} (${d.versionId})`, () => {
      const s = section(d.ref);
      const lines = s.split("\n").map((l) => l.trim());
      expect(s).toContain(`(\`${d.versionId}\`)`);
      expect(lines).toContain(`**${d.title}**`);
      for (const p of d.paragraphs) expect(lines).toContain(p);
      for (const b of d.bullets) expect(lines).toContain(`- ${b}`);
      // Every bullet of the section is shown (except T3's personal-rule line, rendered as a field).
      const docBullets = lines.filter((l) => l.startsWith("- ") && !l.startsWith("- Your personal AI-use rule"));
      expect(docBullets).toEqual(d.bullets.map((b) => `- ${b}`));
      expect(s).toContain(`[ ${d.button} ]`);
    });
  }

  it("T1's quiz question and correct choice are word for word", () => {
    const s = section("T1");
    expect(s).toContain(`*"${TEEN_AGREEMENT.quiz.question}"*`);
    expect(s).toContain(`*"${TEEN_AGREEMENT.quiz.correct}"*`);
    expect(TEEN_AGREEMENT.quiz.proposedWrongChoices).not.toContain(TEEN_AGREEMENT.quiz.correct);
  });

  it("T3's personal-rule line is the field's label and hint", () => {
    const s = section("T3");
    expect(s).toContain(`${ADULT_TERMS.personalRule.label}: ____________________ ${ADULT_TERMS.personalRule.hint}`);
  });

  it("fills the learner's name in T4", () => {
    expect(fillLearnerName(PARENT_PERMISSION.title, "Sam")).toBe("Permission for Sam to use AURÈLE");
  });
});
