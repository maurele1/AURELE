import { NextResponse } from "next/server";
import { withAccess } from "@/lib/access/server";
import { loadReadiness } from "@/lib/consent/server";
import { CONSENT_MESSAGES as M } from "@/lib/consent/messages";
import { jsonError } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// May the signed-in learner start tutoring? Tutoring routes (step 1.9) call
// the same check through requireTutoringReady before anything else.
export const GET = withAccess(
  async (_req, _ctx, access) => {
    const readiness = await loadReadiness(createSupabaseAdminClient(), access.userId);
    if (readiness === "unavailable") return jsonError(503, "unavailable", M.unavailable);
    return NextResponse.json({ readiness }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "learner" },
);
