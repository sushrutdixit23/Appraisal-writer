import type { NextConfig } from "next";
// Sentinel's pages and API answer with these headers (OWASP ASVS 4.0.3, V14.4). Scoped to Sentinel so the other apps in this repository are unchanged.
// no-referrer because review and data-request links carry a token in the address, which a Referer header would hand to any site the page links to.
// The Content-Security-Policy is set per request in middleware.ts, because it carries a fresh nonce (app/sentinel/lib/csp.ts).
export const SENTINEL_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // The development badge sat over the account row in the side nav, in every screenshot taken from the demo (npm run demo runs next dev).
  devIndicators: false,
  async headers() {
    return [
      { source: "/sentinel/:path*", headers: SENTINEL_SECURITY_HEADERS },
      { source: "/sentinel", headers: SENTINEL_SECURITY_HEADERS },
      { source: "/api/sentinel/:path*", headers: SENTINEL_SECURITY_HEADERS },
      // The public link pages carry a token in the address too.
      { source: "/submit/:path*", headers: SENTINEL_SECURITY_HEADERS },
      { source: "/sentinel-review/:path*", headers: SENTINEL_SECURITY_HEADERS },
    ];
  },
  // pdf-parse (pdf.js plus a native canvas binding) cannot be bundled by webpack: the Sentinel
  // extraction route failed on load with "Object.defineProperty called on non-object" until these
  // were left as plain runtime requires.
  // unzipper (inside exceljs) refers to optional cloud-storage clients it only needs to open zips straight from S3; webpack cannot resolve those,
  // so it stays a plain runtime require, as above.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas", "tesseract.js", "unzipper"],
  // Vercel's build-time file tracer cannot see pdfkit's dynamic
  // require() calls for its standard font files (Helvetica.cjs etc.),
  // so those files get silently excluded from the deployed function
  // bundle unless explicitly included here. Scoped to the PDF export
  // route only, not applied globally.
  outputFileTracingIncludes: {
    "/api/sentinel/export/pdf": ["./node_modules/pdfkit/js/**/*", "./app/sentinel/lib/pdf/fonts/*.ttf"],
    // Tesseract's worker script, its WebAssembly core and the English model are loaded by path at run time, which the
    // file tracer cannot see either. Scoped to the OCR route only.
    "/api/sentinel/ocr": [
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/**/*",
    ],
  },
};
export default nextConfig;
