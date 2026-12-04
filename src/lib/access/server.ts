import "server-only";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";
import { logEvent } from "@/lib/log";
import { decideAccess, type AccessDecision, type DenyReason } from "./decide";
import { DENY_MESSAGES, DENY_STATUS } from "./messages";
import { loadSubject } from "./subject";
import { verifyUser } from "./user";

export type Allowed = Extract<AccessDecision, { allow: true }>;

/** Full private-testing decision for the current request (cookies). */
export async function getAccess(opts: { adminStatusView?: boolean } = {}): Promise<AccessDecision> {
  // Reading cookies stays outside the try block: Next.js signals dynamic
  // rendering by throwing from cookies(), and that must not be swallowed.
  const client = await createSupabaseServerClient();
  let privateTesting;
  let subject;
  try {
    const verified = await verifyUser(client);
    privateTesting = await switchState("access.private_testing");
    subject =
      verified.kind === "user"
        ? await loadSubject(createSupabaseAdminClient(), verified.user.id)
        : verified;
  } catch {
    logEvent("error", "access.lookup_failed");
    return { allow: false, reason: "unavailable" };
  }
  return decideAccess({ privateTesting, subject, adminStatusView: opts.adminStatusView });
}

export function denyJson(reason: DenyReason): NextResponse {
  return NextResponse.json({ error: reason, message: DENY_MESSAGES[reason] }, { status: DENY_STATUS[reason] });
}

type Handler<C> = (req: Request, ctx: C, access: Allowed) => Promise<Response> | Response;

/**
 * Wraps every API route handler. The proxy checks the gate too; this second
 * check means a route stays protected even if the proxy is bypassed.
 */
export function withAccess<C = unknown>(handler: Handler<C>, opts: { admin?: boolean; role?: "parent" | "learner" } = {}) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const access = await getAccess();
    if (!access.allow) return denyJson(access.reason);
    if (opts.admin && !access.isAdmin) return denyJson("not_invited");
    if (opts.role && access.role !== opts.role) return denyJson("not_invited");
    return handler(req, ctx, access);
  };
}

/** For server pages: returns the allowed user or redirects. */
export async function requirePageAccess(
  opts: { admin?: boolean; adminStatusView?: boolean; role?: "parent" | "learner" } = {},
): Promise<Allowed> {
  const access = await getAccess({ adminStatusView: opts.adminStatusView });
  if (!access.allow) redirect(pageFor(access.reason));
  if (opts.admin && !access.isAdmin) redirect("/no-access");
  if (opts.role && access.role !== opts.role) redirect("/no-access");
  return access;
}

export function pageFor(reason: DenyReason): string {
  return reason === "unavailable" ? "/unavailable" : reason === "not_signed_in" ? "/sign-in" : reason === "paused" ? "/paused" : "/no-access";
}
