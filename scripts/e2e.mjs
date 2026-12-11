// npm run test:e2e: the real-browser checks, the accessibility check and a screenshot crawl, in one command.
// Starts the fake backend and the Next dev server exactly as tests/sentinel/e2e/browser.cjs describes, runs
// browser.cjs, then restarts the fake backend (browser.cjs changes its data, and a second run against the same
// one fails) and runs a11y.cjs and crawl.cjs. Needs Playwright's Chromium: npx playwright install chromium.
//
//   npm run test:e2e                 screenshots go to e2e-shots/, reports to e2e-report/
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FAKE_PORT = 4010, APP_PORT = 3100;
const node = process.execPath;
const e2e = (f) => join(root, "tests", "sentinel", "e2e", f);

const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const compiled = spawnSync(node, [tsc, "-p", join(root, "tests", "sentinel", "tsconfig.json")], { cwd: root, stdio: "inherit" });
if (compiled.status !== 0) { console.error("Could not compile the fake backend and fixtures."); process.exit(compiled.status ?? 1); }

const children = new Set();
// Each server runs in its own process group, so stopping it also stops the workers it starts (next dev forks one).
const stopAll = () => { for (const c of children) { try { process.kill(-c.pid, "SIGTERM"); } catch { /* gone */ } } };
process.on("exit", stopAll);
process.on("SIGINT", () => process.exit(130));

function start(cmd, args, env = {}) {
  const c = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: "inherit", detached: true });
  children.add(c);
  c.on("exit", () => children.delete(c));
  return c;
}

async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) {
    try { const r = await fetch(url); if (r.status < 500) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${url} did not answer within ${seconds} seconds`);
}

function run(file, args = []) {
  const r = spawnSync(node, [file, ...args], { cwd: root, stdio: "inherit", env: process.env });
  return r.status ?? 1;
}

const appEnv = {
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  ANTHROPIC_API_KEY: "k",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
  NEXT_TELEMETRY_DISABLED: "1",
  // bseindia.com is reachable from CI runners but not from every laptop: switch it off so the BSE check means the same everywhere.
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${e2e("offline-bse.cjs")}`.trim(),
};

let fake = start(node, [e2e("serve-fake.cjs"), String(FAKE_PORT)]);
await waitFor(`http://127.0.0.1:${FAKE_PORT}/rest/v1/`, 60);
start(node, [join(root, "node_modules", "next", "dist", "bin", "next"), "dev", "-p", String(APP_PORT)], appEnv);
await waitFor(`http://127.0.0.1:${APP_PORT}/sentinel/projects`, 180);

const results = {};
mkdirSync(join(root, "e2e-shots", "failures"), { recursive: true });
process.env.SHOTS_DIR = join(root, "e2e-shots", "failures"); // failure screenshots land in the uploaded artifact
results.browser = run(e2e("browser.cjs"));

process.kill(-fake.pid, "SIGTERM");
await new Promise((r) => setTimeout(r, 1500));
fake = start(node, [e2e("serve-fake.cjs"), String(FAKE_PORT)]);
await waitFor(`http://127.0.0.1:${FAKE_PORT}/rest/v1/`, 60);

mkdirSync(join(root, "e2e-report"), { recursive: true });
results.a11y = run(e2e("a11y.cjs"), ["--out", join(root, "e2e-report", "a11y.json")]);
results.crawl = run(e2e("crawl.cjs"), ["--out", join(root, "e2e-report", "crawl.json"), "--shots", join(root, "e2e-shots")]);

console.log("\nBrowser checks:", results.browser === 0 ? "pass" : "FAIL", "| Accessibility:", results.a11y === 0 ? "pass" : "FAIL", "| Crawl:", results.crawl === 0 ? "pass" : "FAIL");
stopAll();
process.exit(Object.values(results).some((s) => s !== 0) ? 1 : 0);
