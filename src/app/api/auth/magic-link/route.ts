import { NextResponse } from "next/server";
import { z } from "zod";
import { DENY_MESSAGES } from "@/lib/access/messages";
import { clientIp, loginAllowed, loginKeys, recordLoginFailure } from "@/lib/auth/rate-limit";
import { getPublicEnv } from "@/lib/env";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Public route: emails a one-time sign-in link to an existing account. The
// answer is the same whether or not the address has an account. The gate is
// applied when the link is opened (/auth/callback).

const Body = z.object({ email: z.email().max(254) });

export const LINK_SENT = "If this email can sign in to AURÈLE, a sign-in link is on its way. Open it on this device.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);
  const email = body.email.trim().toLowerCase();

  if ((await switchState("access.private_testing")) === "unavailable") {
    return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  }

  const admin = createSupabaseAdminClient();
  const keys = loginKeys(clientIp(req), `email:${email}`);
  const allowed = await loginAllowed(admin, keys);
  if (allowed === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  // Each request counts toward the limit, so links cannot be requested endlessly.
  await recordLoginFailure(admin, keys);
  if (allowed === "ok") {
    const origin = getPublicEnv().NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback` },
    });
    if (error) logEvent("info", "magic_link.not_sent", { code: error.code ?? "error" });
  }
  return NextResponse.json({ ok: true, message: LINK_SENT }, { headers: { "Cache-Control": "no-store" } });
}
