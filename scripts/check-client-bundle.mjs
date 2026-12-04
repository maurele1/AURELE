// Fails if a server secret appears in the browser bundle (.next/static).
// CI builds with sentinel secret values, then runs this script.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), ".next", "static");
if (!existsSync(dir)) {
  console.error("No .next/static folder. Run `npm run build` first.");
  process.exit(1);
}

const secretNames = ["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "EMAIL_API_KEY"];
const needles = secretNames.flatMap((n) => {
  const v = process.env[n];
  return v && v.trim().length >= 8 ? [{ name: n, value: v }] : [];
});
if (needles.length === 0) {
  console.error("Set sentinel values for the secrets (at least 8 characters) before running this check.");
  process.exit(1);
}

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const leaks = [];
for (const file of walk(dir)) {
  const content = readFileSync(file, "utf8");
  for (const { name, value } of needles) {
    if (content.includes(value)) leaks.push(`${name} found in ${file}`);
  }
}

if (leaks.length) {
  console.error("Secret values found in the browser bundle:\n" + leaks.join("\n"));
  process.exit(1);
}
console.log(`Checked ${needles.length} secret(s): none found in the browser bundle.`);
