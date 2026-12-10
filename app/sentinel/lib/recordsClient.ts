"use client";

// The browser's way to save anything except a statement: one call to /api/sentinel/records, with the signed-in person's token.
// The server checks who they are and that the company is theirs; see app/api/sentinel/records/route.ts.

import { supabase } from "../../lib/supabase";

export type RecordsResult<T = Record<string, unknown>> = { ok: true; data: T } | { ok: false; error: string };

export async function writeRecords<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<RecordsResult<T>> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { ok: false, error: "Not signed in. Sign in to Sentinel in this browser, then try again." };
  try {
    const res = await fetch("/api/sentinel/records", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: typeof json.error === "string" ? json.error : "The save was refused." };
    return { ok: true, data: json as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "The request failed." };
  }
}
