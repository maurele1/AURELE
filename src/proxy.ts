import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { decideAccess, type DenyReason } from "@/lib/access/decide";
import { DENY_MESSAGES, DENY_STATUS } from "@/lib/access/messages";
import { ADMIN_STATUS_PATH, isAdminPath, isApiPath, isParentPath, isPublicPath } from "@/lib/access/paths";
import { loadSubject } from "@/lib/access/subject";
import { verifyUser } from "@/lib/access/user";
import { cacheTtlFromEnv, createSwitchReader, type SwitchReader } from "@/lib/switches/reader";

/**
 * First layer of the private-testing gate, run before every route. Each page
 * and API route checks again on its own (requirePageAccess / withAccess).
 */

let switches: SwitchReader | undefined;

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && anon && service ? { url, anon, service } : undefined;
}

function deny(request: NextRequest, reason: DenyReason, base: NextResponse): NextResponse {
  const pathname = request.nextUrl.pathname;
  let res: NextResponse;
  if (isApiPath(pathname)) {
    res = NextResponse.json({ error: reason, message: DENY_MESSAGES[reason] }, { status: DENY_STATUS[reason] });
  } else {
    const target = reason === "unavailable" ? "/unavailable" : reason === "not_signed_in" ? "/sign-in" : reason === "paused" ? "/paused" : "/no-access";
    res = NextResponse.redirect(new URL(target, request.url));
  }
  for (const c of base.cookies.getAll()) res.cookies.set(c);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;
  const e = env();

  // Missing configuration: public pages still render, everything else is unavailable.
  if (!e) return isPublicPath(pathname) ? response : deny(request, "unavailable", response);

  const supabase = createServerClient(e.url, e.anon, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Refreshes the session cookie when needed, on every request.
  const verified = await verifyUser(supabase);
  if (isPublicPath(pathname)) return response;

  const admin = createClient(e.url, e.service, { auth: { persistSession: false, autoRefreshToken: false } });
  switches ??= createSwitchReader({
    async load() {
      const { data, error } = await admin.from("feature_switches").select("key, enabled, scope");
      if (error) throw error;
      return data ?? [];
    },
    ttlMs: cacheTtlFromEnv(process.env.SWITCH_CACHE_TTL_MS),
    onFailure: (code) => console.error(JSON.stringify({ level: "error", event: code })),
  });

  const privateTesting = await switches.state("access.private_testing");
  const subject = verified.kind === "user" ? await loadSubject(admin, verified.user.id) : verified;
  const decision = decideAccess({ privateTesting, subject, adminStatusView: pathname === ADMIN_STATUS_PATH });

  if (!decision.allow) return deny(request, decision.reason, response);
  if (isAdminPath(pathname) && !decision.isAdmin) return deny(request, "not_invited", response);
  if (isParentPath(pathname) && decision.role !== "parent") return deny(request, "not_invited", response);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
