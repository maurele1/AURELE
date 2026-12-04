import { NextResponse } from "next/server";
import type { z } from "zod";

/** Parses a JSON body with a Zod schema. Returns null on any problem. */
export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | null> {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function jsonError(status: number, error: string, message: string): NextResponse {
  return NextResponse.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

export const BAD_REQUEST_MESSAGE = "Something in this request is not valid.";
