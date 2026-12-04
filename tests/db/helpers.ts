import { Client, type QueryResult } from "pg";

export const IDS = {
  admin: "5e000000-0000-4000-8000-000000000001",
  adultTester: "5e000000-0000-4000-8000-000000000002",
  parent: "5e000000-0000-4000-8000-000000000003",
  teen: "5e000000-0000-4000-8000-000000000004",
  child: "5e000000-0000-4000-8000-000000000005",
  nonTester: "5e000000-0000-4000-8000-000000000006",
  otherParent: "5e000000-0000-4000-8000-000000000007",
} as const;

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. See tests/db/README.md.");
if (/supabase\.co/.test(url)) throw new Error("Refusing to run database tests against a hosted Supabase project.");

export async function connect(): Promise<Client> {
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

export type Q = (sql: string, params?: unknown[]) => Promise<QueryResult>;

/** Runs fn inside a transaction that is always rolled back. */
export async function inTx(client: Client, fn: (q: Q) => Promise<void>): Promise<void> {
  await client.query("begin");
  try {
    await fn((sql, params) => client.query(sql, params as unknown[]));
  } finally {
    await client.query("rollback");
  }
}

/** Switches the current transaction to a browser role, as Supabase's API does. */
export async function actAs(q: Q, who: { role: "anon" } | { role: "authenticated"; id: string }) {
  const claims = who.role === "anon" ? { role: "anon" } : { role: "authenticated", sub: who.id };
  await q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
  await q(`set local role ${who.role}`);
}

export async function backToOwner(q: Q) {
  await q("reset role");
  await q("select set_config('request.jwt.claims', '', true)");
}

/** Expects the statement to fail with the given SQLSTATE. Uses a savepoint so the transaction survives. */
export async function expectError(q: Q, sql: string, params: unknown[] = [], code?: string): Promise<string> {
  await q("savepoint expect_error");
  try {
    await q(sql, params);
  } catch (e) {
    await q("rollback to savepoint expect_error");
    const err = e as { code?: string; message: string };
    if (code && err.code !== code) throw new Error(`Expected SQLSTATE ${code}, got ${err.code}: ${err.message}`);
    return err.code ?? "";
  }
  await q("rollback to savepoint expect_error");
  throw new Error(`Expected an error from: ${sql}`);
}

export const PERMISSION_DENIED = "42501";
export const CHECK_VIOLATION = "23514";
export const UNIQUE_VIOLATION = "23505";

export const HASH = "a".repeat(64);

/** Inserts an exercise as the database owner and returns its id. */
export async function makeExercise(q: Q, learnerId: string, fields: Record<string, unknown> = {}): Promise<string> {
  const cols = { learner_id: learnerId, kind: "problem", prompt: "Solve 3x + 5 = 20", topic: "linear equations", ...fields };
  const keys = Object.keys(cols);
  const r = await q(
    `insert into public.exercises (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
    Object.values(cols),
  );
  return r.rows[0].id as string;
}
