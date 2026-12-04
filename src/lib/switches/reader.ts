/**
 * Feature switch lookups (docs/07-feature-switches.md).
 *
 * Deny, never guess: a lookup returns "on", "off" or "unavailable". Callers
 * treat anything other than "on" as "do not allow this action", and a failed
 * lookup of access.private_testing is never read as "private testing is off".
 */

export type SwitchState = "on" | "off" | "unavailable";

export interface SwitchRow {
  key: string;
  enabled: boolean;
  scope: unknown;
}

export interface SwitchContext {
  country?: string;
}

export interface SwitchReaderOptions {
  /** Loads every switch row. Throws (or rejects) on failure. */
  load: () => Promise<SwitchRow[]>;
  /** Milliseconds a successful read may be reused. Default 30 seconds. */
  ttlMs?: number;
  now?: () => number;
  /** Called on each failed read, with an error code only (never content). */
  onFailure?: (code: string) => void;
}

export interface SwitchReader {
  state(key: string, ctx?: SwitchContext): Promise<SwitchState>;
  /** Forgets the cached snapshot, e.g. after an admin changes a switch. */
  invalidate(): void;
}

const DEFAULT_TTL_MS = 30_000;

/**
 * Cache lifetime. SWITCH_CACHE_TTL_MS can only shorten it (tests use 0 so a
 * simulated failure shows at once); it can never exceed 30 seconds.
 */
export function cacheTtlFromEnv(value: string | undefined): number {
  const n = Number(value);
  if (value === undefined || value.trim() === "" || !Number.isFinite(n) || n < 0) return DEFAULT_TTL_MS;
  return Math.min(n, DEFAULT_TTL_MS);
}

function errorCode(e: unknown): string {
  if (e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string") {
    return `switches.load_failed.${(e as { code: string }).code}`;
  }
  return "switches.load_failed";
}

/** Country scoping: `{ "countries": ["US", ...] }` limits a switch to those countries. */
function inScope(scope: unknown, ctx: SwitchContext | undefined): boolean {
  if (!scope || typeof scope !== "object") return true;
  const countries = (scope as { countries?: unknown }).countries;
  if (!Array.isArray(countries)) return true;
  if (!ctx?.country) return false;
  return countries.includes(ctx.country);
}

export function createSwitchReader(opts: SwitchReaderOptions): SwitchReader {
  const ttl = Math.min(opts.ttlMs ?? DEFAULT_TTL_MS, DEFAULT_TTL_MS);
  const now = opts.now ?? Date.now;
  let snapshot: { rows: Map<string, SwitchRow>; at: number } | undefined;
  let inflight: Promise<Map<string, SwitchRow> | undefined> | undefined;

  async function rows(): Promise<Map<string, SwitchRow> | undefined> {
    if (snapshot && now() - snapshot.at < ttl) return snapshot.rows;
    inflight ??= (async () => {
      try {
        const loaded = await opts.load();
        if (!Array.isArray(loaded)) throw new Error("invalid");
        const map = new Map(loaded.map((r) => [r.key, r]));
        snapshot = { rows: map, at: now() };
        return map;
      } catch (e) {
        // A stale snapshot is never used after its 30 seconds: fail closed.
        snapshot = undefined;
        opts.onFailure?.(errorCode(e));
        return undefined;
      } finally {
        inflight = undefined;
      }
    })();
    return inflight;
  }

  return {
    async state(key, ctx) {
      const map = await rows();
      if (!map) return "unavailable";
      const row = map.get(key);
      if (!row) return "off"; // unknown switches are off, never on
      if (row.enabled !== true) return "off";
      return inScope(row.scope, ctx) ? "on" : "off";
    },
    invalidate() {
      snapshot = undefined;
    },
  };
}
