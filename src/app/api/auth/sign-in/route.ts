import { NextResponse } from "next/server";
import { z } from "zod";
import { decideAccess } from "@/lib/access/decide";
import { DENY_MESSAGES, DENY_STATUS } from "@/lib/access/messages";
import { loadSubject } from "@/lib/access/subject";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Public route: signs in with email and password, then applies the
// private-testing gate. A non-tester is signed straight back out.
// (Magic links, parent and learner sign-in, and rate limits come in step 1.4.)

const Body = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

export const WRONG_CREDENTIALS = "Email or password is incorrect.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);

  const privateTesting = await switchState("access.private_testing");
  if (privateTesting === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: body.email.trim().toLowerCase(), password: body.password });
  if (error || !data.user) return jsonError(401, "wrong_credentials", WRONG_CREDENTIALS);

  const subject = await loadSubject(createSupabaseAdminClient(), data.user.id);
  const decision = decideAccess({ privateTesting, subject });
  if (!decision.allow) {
    await supabase.auth.signOut();
    logEvent("info", "sign_in.denied", { reason: decision.reason });
    return jsonError(DENY_STATUS[decision.reason], decision.reason, DENY_MESSAGES[decision.reason]);
  }
  return NextResponse.json({ ok: true, next: decision.isAdmin ? "/admin/testers" : "/home" }, { headers: { "Cache-Control": "no-store" } });
}
