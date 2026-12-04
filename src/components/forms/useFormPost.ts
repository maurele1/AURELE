"use client";

import { useState } from "react";
import { postJson, type PostResult } from "./postJson";

/** Shared submit state for simple forms that POST to one of our API routes. */
export function useFormPost() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(url: string, body: unknown, fallbackError: string): Promise<PostResult> {
    setBusy(true);
    setError(null);
    const res = await postJson(url, body);
    setBusy(false);
    if (!res.ok) setError(res.message ?? fallbackError);
    return res;
  }
  return { busy, error, submit };
}
