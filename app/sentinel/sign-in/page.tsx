"use client";
export const dynamic = "force-dynamic";

// Sentinel's sign-in page. Signed-out visitors to any Sentinel page come here (lib/session.ts), never to Zyntask's /login.

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { safeNext } from "../lib/session";
import { SignInForm } from "../lib/shell/SignInDialog";
import { SERIF, T } from "../lib/theme";

export default function SentinelSignIn() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const failed = params.get("error");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace(next);
      else setChecking(false);
    });
  }, [router, next]);

  return (
    <div style={{ maxWidth: 440, margin: "6vh auto 0" }}>
      <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.4rem", lineHeight: 1.1, margin: 0 }}>Sign in to Sentinel</h1>
      <p style={{ fontSize: "1.0625rem", lineHeight: 1.55, color: T.inkSoft, margin: "16px 0 28px" }}>Sentinel reads an annual report and shows you the lines a lender can&apos;t afford to miss, each with its page.</p>
      {checking ? <p role="status" style={{ color: T.inkSoft }}>Checking whether you are already signed in&hellip;</p> : <SignInForm next={next} error={failed ? "That sign-in link didn't work or has expired. Ask for a new one." : null} />}
    </div>
  );
}
