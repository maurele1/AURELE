import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/log";
import { cacheTtlFromEnv, createSwitchReader, type SwitchContext, type SwitchReader, type SwitchState } from "./reader";

let reader: SwitchReader | undefined;

function getReader(): SwitchReader {
  reader ??= createSwitchReader({
    async load() {
      const { data, error } = await createSupabaseAdminClient().from("feature_switches").select("key, enabled, scope");
      if (error) throw error;
      return data ?? [];
    },
    ttlMs: cacheTtlFromEnv(process.env.SWITCH_CACHE_TTL_MS),
    onFailure: (code) => logEvent("error", code),
  });
  return reader;
}

/** Server-side switch lookup. Anything but "on" means the action is denied. */
export function switchState(key: string, ctx?: SwitchContext): Promise<SwitchState> {
  return getReader().state(key, ctx);
}

export function invalidateSwitches(): void {
  reader?.invalidate();
}
