// npm run demo: Sentinel on fictional data, with no Supabase and no sign-in. Starts a fake Supabase (tests/sentinel/e2e/serve-fake.cjs) seeded with
// a five-year history, then the Next dev server pointed at it, and prints the address to open. Nothing here touches a real database or key.
//
//   npm run demo            then open  http://localhost:3100/demo-signin
//   npm run demo -- --real  adds real companies read from their annual reports by the app's own rules: TCS, Infosys and IT peers
//                           (tests/sentinel/e2e/tech-seed.json) and the companies in tests/sentinel/e2e/report-seed.json
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FAKE_PORT = 4010, APP_PORT = 3100;

console.log("Compiling the fake backend (about a minute the first time)...");
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const build = spawnSync(process.execPath, [tsc, "-p", join(root, "tests", "sentinel", "tsconfig.json")], { stdio: "inherit", cwd: root });
if (build.status !== 0) { console.error("Could not compile the fake backend."); process.exit(build.status ?? 1); }

const children = [];
const stop = () => { for (const c of children) { try { c.kill(); } catch { /* already gone */ } } };
process.on("SIGINT", () => { stop(); process.exit(0); });
process.on("exit", stop);

const real = process.argv.includes("--real");
if (real) console.log("Adding the real companies (tech-seed.json and report-seed.json).");
const seeds = real ? [join(root, "tests", "sentinel", "e2e", "tech-seed.json"), join(root, "tests", "sentinel", "e2e", "report-seed.json")].join(",") : process.env.SENTINEL_FAKE_EXTRA;
const fake = spawn(process.execPath, [join(root, "tests", "sentinel", "e2e", "serve-fake.cjs"), String(FAKE_PORT)], { cwd: root, env: { ...process.env, SENTINEL_DEMO: "1", ...(seeds ? { SENTINEL_FAKE_EXTRA: seeds } : {}) }, stdio: "inherit" });
children.push(fake);
fake.on("exit", (code) => { if (code) { console.error(`The fake backend stopped (code ${code}). Is port ${FAKE_PORT} already in use?`); process.exit(code); } });

const env = {
  ...process.env,
  ...(real ? { NEXT_PUBLIC_SENTINEL_DEMO_LABEL: "Demo: real annual reports read by Sentinel's rules (not hand-checked), plus fictional companies" } : {}),
  NEXT_PUBLIC_SENTINEL_DEMO: "1",
  // Set NEXT_PUBLIC_SENTINEL_DEMO_LABEL when the seed is a real company (SENTINEL_FAKE_EXTRA), so the banner does not call it fictional.
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  ANTHROPIC_API_KEY: "demo-not-a-real-key",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
};
const next = spawn(process.execPath, [join(root, "node_modules", "next", "dist", "bin", "next"), "dev", "-p", String(APP_PORT)], { cwd: root, env, stdio: "inherit" });
children.push(next);
next.on("exit", (code) => { stop(); process.exit(code ?? 0); });
setTimeout(() => console.log(`\n  Open  http://localhost:${APP_PORT}/demo-signin   (${real ? "real and fictional" : "fictional"} data; Ctrl+C stops both servers)\n`), 6000);
