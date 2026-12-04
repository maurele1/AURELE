import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIXED_TEXTS } from "@/lib/texts/fixed-texts";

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
      expect(s).toContain(`(\`${t.versionId}\`)`);
      const quoted = s
        .split("\n")
        .filter((l) => l.startsWith("> "))
        .map((l) => l.slice(2).trim());
      expect(quoted).toContain(t.text);
    });
  }
});
