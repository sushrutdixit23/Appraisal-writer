// Sentinel's pages get a Content-Security-Policy with a fresh nonce per request (see app/sentinel/lib/csp.ts). Every other path passes
// through unchanged, as before.
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, coversPath, newNonce } from "./app/sentinel/lib/csp";

export function middleware(req: NextRequest) {
  if (!coversPath(req.nextUrl.pathname)) return NextResponse.next();
  const nonce = newNonce();
  const csp = buildCsp(nonce, { dev: process.env.NODE_ENV === "development", supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL });
  // Next.js reads the nonce from the policy on the request and adds it to the scripts it renders.
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: ["/dashboard/:path*", "/sentinel", "/sentinel/:path*", "/submit/:path*", "/sentinel-review/:path*"],
};
