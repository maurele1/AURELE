export type PostResult = { ok: true; data: Record<string, unknown> } | { ok: false; message: string | null };

/** POSTs JSON to one of our API routes. Returns the server's neutral message on failure. */
export async function postJson(url: string, body: unknown): Promise<PostResult> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, data };
    return { ok: false, message: typeof data.message === "string" ? data.message : null };
  } catch {
    return { ok: false, message: null };
  }
}
