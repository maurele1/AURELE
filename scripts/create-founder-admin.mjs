// One-time script: creates the founder's platform_admin account (docs/07).
// The founder's admin account is never created through public sign-up.
//
// Usage (from the project folder, with .env.local filled in):
//   node --env-file=.env.local scripts/create-founder-admin.mjs --email you@example.com --name "Your Name"
//
// It sends a Supabase invitation email; the founder sets a password from it.
// It refuses to run if a platform_admin already exists.
import { pathToFileURL } from "node:url";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase service-role client
 * @param {{ email: string, displayName: string, redirectTo?: string }} input
 */
export async function createFounderAdmin(supabase, input) {
  const email = String(input.email ?? "").trim().toLowerCase();
  const displayName = String(input.displayName ?? "").trim();
  if (!EMAIL.test(email)) throw new Error("A valid --email is required.");
  if (displayName.length < 1 || displayName.length > 80) throw new Error("--name must be 1 to 80 characters.");

  const existing = await supabase.from("accounts").select("id").eq("role", "platform_admin").limit(1);
  if (existing.error) throw new Error(`Could not check existing admins (${existing.error.code ?? "error"}).`);
  if (existing.data.length > 0) throw new Error("A platform admin already exists. This script runs only once.");

  const invited = await supabase.auth.admin.inviteUserByEmail(email, input.redirectTo ? { redirectTo: input.redirectTo } : undefined);
  if (invited.error || !invited.data?.user) throw new Error(`Invitation failed (${invited.error?.code ?? invited.error?.status ?? "error"}).`);
  const id = invited.data.user.id;

  const steps = [
    () => supabase.from("accounts").insert({ id, role: "platform_admin", display_name: displayName, login_kind: "email", is_synthetic: false }),
    () => supabase.from("approved_testers").insert({ account_id: id, approved_by: id }),
    () =>
      supabase.from("audit_log").insert({
        actor_id: id,
        action: "founder_admin.created",
        target: `account:${id}`,
        details: {},
        reason: "One-time founder admin seed script",
      }),
  ];
  for (const step of steps) {
    const { error } = await step();
    if (error) {
      // Undo the auth user so the script can be run again cleanly.
      await supabase.auth.admin.deleteUser(id);
      throw new Error(`Setup failed and was rolled back (${error.code ?? "error"}).`);
    }
  }
  return { id };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example with --env-file=.env.local).");
    process.exit(1);
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { id } = await createFounderAdmin(supabase, { email: arg("email"), displayName: arg("name"), redirectTo: arg("redirect-to") });
    console.log(`Founder admin created (account ${id}). Check your inbox for the invitation email.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : "Failed.");
    process.exit(1);
  }
}
