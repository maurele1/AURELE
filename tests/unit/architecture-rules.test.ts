import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Static checks for CLAUDE.md rules 5 and 8, alongside the ESLint rule.
const root = process.cwd();

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [p] : [];
  });
}

const sources = files(join(root, "src")).map((p) => ({
  path: relative(root, p).replaceAll("\\", "/"),
  code: readFileSync(p, "utf8"),
}));

const importsOf = (code: string) =>
  [...code.matchAll(/(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|^import\s+['"]([^'"]+)['"]/gm)].map(
    (m) => m[1] ?? m[2] ?? m[3],
  );

// Routes and pages that may skip the gate. Each enforces private testing itself.
const PUBLIC_API_ROUTES = new Set([
  "src/app/api/auth/sign-in/route.ts",
  "src/app/api/auth/sign-out/route.ts",
  "src/app/api/invitations/accept/route.ts",
  "src/app/api/auth/learner-sign-in/route.ts",
  "src/app/api/auth/magic-link/route.ts",
  "src/app/api/learner-invitations/accept/route.ts",
]);
const PUBLIC_PAGES = new Set([
  "src/app/page.tsx",
  "src/app/sign-in/page.tsx",
  "src/app/unavailable/page.tsx",
  "src/app/no-access/page.tsx",
  "src/app/invite/[token]/page.tsx",
  "src/app/learner-invite/[token]/page.tsx",
  "src/app/learner-login/page.tsx",
  "src/app/paused/page.tsx",
]);

describe("architecture rules", () => {
  it("every API route handler is wrapped in withAccess, except the public ones", () => {
    const routes = sources.filter((f) => /^src\/app\/api\/.*\/route\.ts$/.test(f.path));
    expect(routes.length).toBeGreaterThan(0);
    const unguarded = routes.filter((f) => {
      if (PUBLIC_API_ROUTES.has(f.path)) return false;
      const handlers = [...f.code.matchAll(/export\s+(?:const|async function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b(.*)/g)];
      return handlers.length === 0 || handlers.some((m) => !/=\s*withAccess/.test(m[2]));
    });
    expect(unguarded.map((f) => f.path)).toEqual([]);
  });

  it("every page calls requirePageAccess, except the public ones", () => {
    const pages = sources.filter((f) => /^src\/app\/.*page\.tsx$/.test(f.path));
    const unguarded = pages.filter((f) => !PUBLIC_PAGES.has(f.path) && !/await requirePageAccess\(/.test(f.code));
    expect(unguarded.map((f) => f.path)).toEqual([]);
  });

  it("the proxy's public list matches the public routes and pages", async () => {
    const { isPublicPath } = await import("@/lib/access/paths");
    for (const r of PUBLIC_API_ROUTES) expect(isPublicPath(r.replace(/^src\/app/, "").replace(/\/route\.ts$/, "")), r).toBe(true);
    expect(isPublicPath("/home")).toBe(false);
  });

  it("only src/lib/ai/ imports an AI provider SDK", () => {
    const offenders = sources.filter(
      (f) =>
        !f.path.startsWith("src/lib/ai/") &&
        importsOf(f.code).some((i) => /^(@anthropic-ai\/|openai$|@google\/genai|@mistralai\/)/.test(i)),
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("modules that hold secrets are marked server-only", () => {
    for (const path of ["src/lib/supabase/admin.ts", "src/lib/env.server.ts", "src/lib/supabase/server.ts"]) {
      const f = sources.find((s) => s.path === path);
      expect(f, path).toBeDefined();
      expect(f!.code).toMatch(/^import "server-only";/m);
    }
  });

  it("no client component imports the service-role client or server env", () => {
    const offenders = sources.filter(
      (f) =>
        /^["']use client["'];?/m.test(f.code) &&
        importsOf(f.code).some((i) => /supabase\/admin|env\.server|supabase\/server/.test(i)),
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("SUPABASE_SERVICE_ROLE_KEY is only read in server-only modules", () => {
    const offenders = sources.filter(
      (f) => f.code.includes("SUPABASE_SERVICE_ROLE_KEY") && !/^import "server-only";/m.test(f.code) &&
        f.path !== "src/lib/env.ts" &&
        // The proxy runs only on the server and cannot import "server-only";
        // the browser-bundle check covers it.
        f.path !== "src/proxy.ts",
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });
});
