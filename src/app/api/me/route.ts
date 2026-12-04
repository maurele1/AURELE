import { NextResponse } from "next/server";
import { withAccess } from "@/lib/access/server";

/** Signed-in tester's own id and role flag. Proves the gate on API routes. */
export const GET = withAccess(async (_req, _ctx, access) =>
  NextResponse.json({ id: access.userId, isAdmin: access.isAdmin }, { headers: { "Cache-Control": "no-store" } }),
);
