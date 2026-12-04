import { NextResponse } from "next/server";
import { z } from "zod";
import { DENY_MESSAGES, DENY_STATUS } from "@/lib/access/messages";
import { finishSignIn, landingFor } from "@/lib/auth/finish-sign-in";
import { clearLoginFailures, clientIp, loginAllowed, loginKeys, recordLoginFailure } from "@/lib/auth/rate-limit";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Public route: email and password sign-in for adult testers, parents and
// teens with their own email. Rate limited per IP and per email; one generic
// message for every credential failure, including a lockout.

const Body = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

export const WRONG_CREDENTIALS = "Email or password is incorrect.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);
  const email = body.email.trim().toLowerCase();

  const privateTesting = await switchState("access.private_testing");
  if (privateTesting === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);

  const admin = createSupabaseAdminClient();
  const keys = loginKeys(clientIp(req), `email:${email}`);
  const allowed = await loginAllowed(admin, keys);
  if (allowed === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (allowed === "blocked") return jsonError(401, "wrong_credentials", WRONG_CREDENTIALS);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: body.password });
  if (error || !data.user) {
    await recordLoginFailure(admin, keys);
    return jsonError(401, "wrong_credentials", WRONG_CREDENTIALS);
  }
  await clearLoginFailures(admin, keys);

  const decision = await finishSignIn(supabase, admin, data.user.id, privateTesting);
  if (!decision.allow) return jsonError(DENY_STATUS[decision.reason], decision.reason, DENY_MESSAGES[decision.reason]);
  return NextResponse.json({ ok: true, next: landingFor(decision) }, { headers: { "Cache-Control": "no-store" } });
}
