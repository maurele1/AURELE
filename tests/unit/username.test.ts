import { describe, expect, it } from "vitest";
import { internalLearnerEmail, normalizeUsername, usernameProblem } from "@/lib/auth/username";

describe("username normalization (NFKC, then lowercase)", () => {
  it("lowercases and trims", () => {
    expect(normalizeUsername("  Synth_Teen ")).toBe("synth_teen");
  });

  it("folds compatibility characters such as full-width letters", () => {
    expect(normalizeUsername("ＳＹＮＴＨ＿ＴＥＥＮ")).toBe("synth_teen");
    expect(normalizeUsername("ﬁsh_2024")).toBe("fish_2024");
  });
});

describe("username rules", () => {
  it("accepts 4 to 20 characters of a–z, digits and underscore, starting with a letter", () => {
    for (const ok of ["abcd", "a_b_c", "math_fan_99", "a".repeat(20)]) expect(usernameProblem(ok), ok).toBeNull();
  });

  it("rejects bad formats", () => {
    for (const bad of ["abc", "a".repeat(21), "1abc", "_abc", "ab-cd", "ab cd", "ab.cd", "élise_1", "x@y.co"]) {
      expect(usernameProblem(bad), bad).toBe("format");
    }
  });

  it("rejects blocked words", () => {
    for (const bad of ["admin_kid", "aurele_fan", "the_teacher", "support01", "nazi_cat"]) {
      expect(usernameProblem(bad), bad).toBe("blocked");
    }
  });

  it("rejects the learner's full name", () => {
    expect(usernameProblem("jane_doe", "Jane Doe")).toBe("personal");
    expect(usernameProblem("janedoe", "Jane Doe")).toBe("personal");
    expect(usernameProblem("doe_jane_7", "Jane Doe")).toBe("personal");
    expect(usernameProblem("jane_rocks", "Jane Doe")).toBeNull();
  });
});

describe("internal learner address", () => {
  it("uses the reserved .invalid domain", () => {
    expect(internalLearnerEmail("abc")).toBe("abc@learners.aurele.invalid");
  });
});
