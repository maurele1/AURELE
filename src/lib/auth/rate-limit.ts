import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logEvent } from "@/lib/log";

/** docs/05: for example 5 failed attempts per 15 minutes, then a cool-down. */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW = "15 minutes";

const hash = (s: string) => createHash("sha256").update(s, "utf8").digest("hex").slice(0, 32);

/** Keys per IP and per normalized identifier, hashed so no username or IP is stored. */
export function loginKeys(ip: string, identifier: string): { ip: string; user: string } {
  return { ip: `login:ip:${hash(ip)}`, user: `login:user:${hash(identifier)}` };
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

/** "blocked" when either key is over the limit; "unavailable" when the check fails (deny). */
export async function loginAllowed(admin: SupabaseClient, keys: { ip: string; user: string }): Promise<"ok" | "blocked" | "unavailable"> {
  const { data, error } = await admin.rpc("rate_limit_blocked", {
    p_keys: [keys.ip, keys.user],
    p_max: LOGIN_MAX_FAILURES,
    p_window: LOGIN_WINDOW,
  });
  if (error) return "unavailable";
  if (data === true) {
    logEvent("warn", "login.rate_limited");
    return "blocked";
  }
  return "ok";
}

export async function recordLoginFailure(admin: SupabaseClient, keys: { ip: string; user: string }): Promise<void> {
  await admin.rpc("rate_limit_fail", { p_keys: [keys.ip, keys.user], p_window: LOGIN_WINDOW });
}

/** A successful sign-in clears the identifier's counter (not the IP's). */
export async function clearLoginFailures(admin: SupabaseClient, keys: { ip: string; user: string }): Promise<void> {
  await admin.rpc("rate_limit_clear", { p_keys: [keys.user] });
}
