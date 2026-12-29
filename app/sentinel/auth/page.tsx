"use client";
export const dynamic = "force-dynamic";

// Where the emailed link and Google sign-in come back to. It finishes the sign-in and returns the analyst to the Sentinel
// page they were on, instead of Zyntask's /auth/callback, which sends people to Zyntask's own setup.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { safeNext } from "../lib/session";
import { T } from "../lib/theme";

export default function SentinelAuth() {
  const router = useRouter();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = safeNext(params.get("next"));
    const fail = () => router.replace(`/sentinel/sign-in?error=link&next=${encodeURIComponent(next)}`);
    let done = false;
    const go = () => { if (!done) { done = true; router.replace(next); } };
    (async () => {
      const code = params.get("code");
      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error && data.session) return go();
      }
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const at = hash.get("access_token"), rt = hash.get("refresh_token");
      if (at && rt) {
        const { data, error } = await supabase.auth.setSession({ access_token: at, refresh_token: rt });
        if (!error && data.session) return go();
      }
      const { data } = await supabase.auth.getSession();
      if (data.session) return go();
      if (params.get("error") || hash.get("error")) return fail();
      const sub = supabase.auth.onAuthStateChange((event, session) => { if (event === "SIGNED_IN" && session) { sub.data.subscription.unsubscribe(); go(); } });
      setTimeout(() => { sub.data.subscription.unsubscribe(); if (!done) fail(); }, 10000);
    })();
  }, [router]);
  return <p role="status" style={{ color: T.inkSoft, padding: "4rem 0", textAlign: "center" }}>Signing you in to Sentinel&hellip;</p>;
}
