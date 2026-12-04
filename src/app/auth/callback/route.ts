import { NextResponse } from "next/server";
import { pageFor } from "@/lib/access/server";
import { finishSignIn, landingFor } from "@/lib/auth/finish-sign-in";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Magic-link landing: exchanges the one-time code for a session, then applies
// the private-testing gate exactly as password sign-in does.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin), { headers: { "Cache-Control": "no-store" } });
  if (!code) return to("/sign-in");

  const privateTesting = await switchState("access.private_testing");
  if (privateTesting === "unavailable") return to("/unavailable");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return to("/sign-in?link=expired");

  const decision = await finishSignIn(supabase, createSupabaseAdminClient(), data.user.id, privateTesting);
  return to(decision.allow ? landingFor(decision) : pageFor(decision.reason));
}
