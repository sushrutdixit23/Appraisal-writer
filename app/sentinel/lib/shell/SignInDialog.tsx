"use client";

// Sentinel's sign-in form, used on its own page and as a pop-up. Email gets a one-time link; Google signs in at once.
// Both come back to /sentinel/auth, which returns the analyst to the page they were on.

import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { authReturnUrl, safeNext } from "../session";
import { SERIF, T } from "../theme";

const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", fontFamily: "inherit", fontSize: "1rem", height: 48, padding: "0 0.9rem", border: `1px solid ${T.rule}`, borderRadius: 8, background: T.card, color: T.ink };
const primary: React.CSSProperties = { width: "100%", height: 48, border: 0, borderRadius: 8, background: T.positive, color: "#FFFFFF", fontFamily: "inherit", fontSize: "1rem", fontWeight: 600, cursor: "pointer" };
const quiet: React.CSSProperties = { width: "100%", height: 48, border: `1px solid ${T.rule}`, borderRadius: 8, background: T.card, color: T.ink, fontFamily: "inherit", fontSize: "1rem", fontWeight: 600, cursor: "pointer" };

export function SignInMark({ size = 32 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" width={size} height={size} style={{ flexShrink: 0 }}>
      <path d="M12 7H8v18h4" fill="none" stroke={T.mark} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.5 12.5h9M15.5 19.5h6" stroke={T.ink} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function SignInForm({ next, autoFocus = true, error: initialError }: { next?: string; autoFocus?: boolean; error?: string | null }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(initialError ? "error" : "idle");
  const [message, setMessage] = useState<string>(initialError ?? "");
  const back = safeNext(next);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setState("error"); setMessage("Enter the email address you use for Sentinel."); return; }
    setState("sending"); setMessage("");
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { emailRedirectTo: authReturnUrl(back), shouldCreateUser: true } });
    if (error) { setState("error"); setMessage(error.message); return; }
    setState("sent");
  }

  async function google() {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: authReturnUrl(back) } });
    if (error) { setState("error"); setMessage(error.message); }
  }

  if (state === "sent") {
    return (
      <div role="status" data-testid="sign-in-sent">
        <p style={{ fontSize: "1.0625rem", lineHeight: 1.55, margin: 0 }}>We sent a sign-in link to <b>{email.trim()}</b>. Open it on this device and Sentinel opens where you left off.</p>
        <p style={{ fontSize: "0.9375rem", color: T.inkSoft, margin: "0.75rem 0 0" }}>Nothing after a minute? Check spam, or <button type="button" onClick={() => setState("idle")} style={{ border: 0, background: "none", padding: 0, color: T.link, font: "inherit", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" }}>use another address</button>.</p>
      </div>
    );
  }

  return (
    <form onSubmit={sendLink} noValidate data-testid="sign-in-form">
      <label htmlFor="sn-email" style={{ display: "block", fontWeight: 600, fontSize: "0.9375rem", marginBottom: 8 }}>Work email</label>
      <input id="sn-email" type="email" autoComplete="email" inputMode="email" required autoFocus={autoFocus} value={email} onChange={(e) => setEmail(e.target.value)} style={field} aria-invalid={state === "error" || undefined} aria-describedby={state === "error" ? "sn-email-error" : undefined} />
      {state === "error" && <p id="sn-email-error" role="alert" style={{ color: T.oxblood, fontSize: "0.9375rem", margin: "0.5rem 0 0" }}>{message}</p>}
      <button type="submit" disabled={state === "sending"} style={{ ...primary, marginTop: 16, opacity: state === "sending" ? 0.7 : 1 }}>{state === "sending" ? "Sending the link\u2026" : "Email me a sign-in link"}</button>
      <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 12, margin: "20px 0", color: T.inkSoft, fontSize: "0.875rem" }}><span style={{ flex: 1, height: 1, background: T.rule }} />or<span style={{ flex: 1, height: 1, background: T.rule }} /></div>
      <button type="button" onClick={google} style={quiet}>Continue with Google</button>
      <p style={{ fontSize: "0.8125rem", color: T.inkSoft, lineHeight: 1.5, margin: "16px 0 0" }}>New to Sentinel? The same link creates your account. Your projects stay private to you.</p>
    </form>
  );
}

/** The sign-in pop-up. Escape, the close button or a click outside closes it; focus stays inside while it is open. */
export function SignInDialog({ open, onClose, next }: { open: boolean; onClose: () => void; next?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (e.key === "Tab" && box.current) {
        const f = box.current.querySelectorAll<HTMLElement>("button, input, a[href]");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; (opener.current as HTMLElement | null)?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(17,20,24,0.5)", display: "grid", placeItems: "center", padding: 16 }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="sn-signin-title" data-testid="sign-in-dialog" style={{ width: "min(26rem, 100%)", background: T.card, color: T.ink, borderRadius: 12, padding: "28px 28px 24px", boxShadow: "0 24px 48px -16px rgba(17,20,24,0.45)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 id="sn-signin-title" style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: SERIF, fontWeight: 600, fontSize: "1.5rem", margin: 0 }}><SignInMark size={28} />Sign in to Sentinel</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 40, height: 40, border: 0, borderRadius: 8, background: "transparent", color: T.inkSoft, fontSize: "1.5rem", cursor: "pointer", lineHeight: 1 }}>&times;</button>
        </div>
        <SignInForm next={next} />
      </div>
    </div>
  );
}
