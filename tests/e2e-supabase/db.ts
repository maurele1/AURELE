import { Client } from "pg";

const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (/supabase\.co/.test(url)) throw new Error("Refusing to run against a hosted Supabase project.");

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}

export const PASSWORD = "synthetic-only-password";
export const USERS = {
  admin: { id: "5e000000-0000-4000-8000-000000000001", email: "admin@synthetic.aurele.invalid" },
  tester: { id: "5e000000-0000-4000-8000-000000000002", email: "adult.tester@synthetic.aurele.invalid" },
  parent: { id: "5e000000-0000-4000-8000-000000000003", email: "parent@synthetic.aurele.invalid" },
  nonTester: { id: "5e000000-0000-4000-8000-000000000006", email: "not.a.tester@synthetic.aurele.invalid" },
  otherParent: { id: "5e000000-0000-4000-8000-000000000007", email: "other.parent@synthetic.aurele.invalid" },
  teen: { id: "5e000000-0000-4000-8000-000000000004", username: "synth_teen" },
} as const;

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

/** Waits for the newest email to this address in the local mail catcher and returns its first link. */
export async function latestEmailLink(to: string, since: Date): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const list = (await res.json()) as { messages?: { ID: string; Created: string }[] };
    // Only an email sent after `since` counts: an older one would hold a used or expired link.
    const id = list.messages?.find((m) => new Date(m.Created).getTime() >= since.getTime() - 1000)?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text?: string; HTML?: string };
      const m = /(https?:\/\/[^\s"<>)]+\/auth\/v1\/verify[^\s"<>)]+)/.exec(`${msg.Text ?? ""} ${msg.HTML ?? ""}`);
      if (m) return m[1].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("No sign-in email arrived");
}

/** Waits until the REST API can (or cannot) read feature_switches, after a schema reload. */
async function waitForSwitches(readable: boolean) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  for (let i = 0; i < 100; i++) {
    const res = await fetch(`${base}/rest/v1/feature_switches?select=key&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (res.ok === readable) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`feature_switches never became ${readable ? "readable" : "unreadable"}`);
}

/** Makes every switch lookup fail (as if the settings store were down). */
export async function breakSwitches() {
  await sql("alter table public.feature_switches rename to feature_switches_unavailable");
  await sql("notify pgrst, 'reload schema'");
  await waitForSwitches(false);
}

export async function restoreSwitches() {
  const renamed = await sql("select 1 from pg_tables where schemaname = 'public' and tablename = 'feature_switches_unavailable'");
  if (renamed.length === 0) return;
  await sql("alter table public.feature_switches_unavailable rename to feature_switches");
  await sql("notify pgrst, 'reload schema'");
  await waitForSwitches(true);
}

export async function accountSnapshot() {
  return sql(`
    select a.id, a.role, a.display_name, p.status, t.revoked_at
    from public.accounts a
    left join public.learner_profiles p on p.learner_id = a.id
    left join public.approved_testers t on t.account_id = a.id
    order by a.id`);
}
