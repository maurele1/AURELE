import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ATTEMPT_LIMIT } from "@/lib/tutor/constants";

const migrations = readdirSync(join(process.cwd(), "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(join(process.cwd(), "supabase/migrations", f), "utf8"))
  .join("\n");

describe("attempt limit", () => {
  it("is fixed at 7 in code", () => {
    expect(ATTEMPT_LIMIT).toBe(7);
  });

  it("matches the database checks on exercises and attempts", () => {
    expect(migrations).toContain(`check (unsuccessful_attempts between 0 and ${ATTEMPT_LIMIT})`);
    expect(migrations).toContain(`check (counter_after between 0 and ${ATTEMPT_LIMIT})`);
  });

  it("is not a stored setting", () => {
    expect(migrations).not.toMatch(/'attempt_limit'/);
  });
});
