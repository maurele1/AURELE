import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { INVITATION_DAYS, newInvitationToken } from "@/lib/access/tokens";
import { internalLearnerEmail, normalizeUsername, usernameProblem } from "@/lib/auth/username";
import { getPublicEnv } from "@/lib/env";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { checkAddLearner } from "@/lib/parent/add-learner-checks";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Parent only: add a teen, either with a parent-managed username or with the
// teen's own email (the teen gets a single-use invitation link). The parent
// link is made only here, from the signed-in parent's session (docs/05).

const Common = z.object({
  displayName: z.string().trim().min(1).max(80),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  country: z.string().regex(/^[A-Z]{2}$/),
});
const Body = z.discriminatedUnion("method", [
  Common.extend({ method: z.literal("username"), username: z.string().max(100), password: z.string().min(12).max(128) }),
  Common.extend({ method: z.literal("email"), email: z.email().max(254) }),
]);

export const USERNAME_MESSAGES = {
  format: "Usernames have 4 to 20 characters: letters a–z, digits and underscores, starting with a letter.",
  blocked: "Please choose a different username.",
  personal: "Please don't use the learner's name in the username.",
  taken: "This username is taken. Please choose another.",
} as const;

export const POST = withAccess(
  async (req, _ctx, access) => {
    const body = await readJson(req, Body);
    if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);
    const admin = createSupabaseAdminClient();

    const check = await checkAddLearner(admin, body.birthDate, body.country);
    if (!check.ok) return jsonError(check.status, check.error, check.message);

    if (body.method === "email") {
      const { token, hash } = newInvitationToken();
      const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 3600 * 1000);
      const { error } = await admin.rpc("create_learner_invitation", {
        p_parent_id: access.userId,
        p_email: body.email,
        p_display_name: body.displayName,
        p_birth_date: body.birthDate,
        p_country: body.country,
        p_token_hash: hash,
        p_expires_at: expiresAt.toISOString(),
      });
      if (error) return jsonError(400, "not_created", "The invitation could not be created.");
      const origin = getPublicEnv().NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
      return NextResponse.json({ ok: true, link: `${origin}/learner-invite/${token}`, expiresAt: expiresAt.toISOString() }, { headers: { "Cache-Control": "no-store" } });
    }

    const username = normalizeUsername(body.username);
    const problem = usernameProblem(username, body.displayName);
    if (problem) return jsonError(400, `username_${problem}`, USERNAME_MESSAGES[problem]);

    const taken = await admin.from("learner_logins").select("learner_id").eq("username_normalized", username).maybeSingle();
    if (taken.error) return jsonError(503, "unavailable", "AURÈLE is unavailable right now. Please try again in a moment.");
    if (taken.data) return jsonError(409, "username_taken", USERNAME_MESSAGES.taken);

    const created = await admin.auth.admin.createUser({
      email: internalLearnerEmail(randomUUID()),
      password: body.password,
      email_confirm: true,
    });
    if (created.error || !created.data.user) return jsonError(400, "not_created", "The learner could not be added.");
    const userId = created.data.user.id;

    const { error } = await admin.rpc("create_parent_managed_learner", {
      p_parent_id: access.userId,
      p_user_id: userId,
      p_username: username,
      p_display_name: body.displayName,
      p_birth_date: body.birthDate,
      p_country: body.country,
    });
    if (error) {
      await admin.auth.admin.deleteUser(userId);
      logEvent("warn", "parent.add_learner_failed", { code: error.code ?? "error" });
      return error.code === "23505"
        ? jsonError(409, "username_taken", USERNAME_MESSAGES.taken)
        : jsonError(400, "not_created", "The learner could not be added.");
    }
    // Only the learner id goes back: never the internal address or the mapping.
    return NextResponse.json({ ok: true, learnerId: userId }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "parent" },
);
