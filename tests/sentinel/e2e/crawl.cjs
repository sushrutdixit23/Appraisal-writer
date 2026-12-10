// Sentinel reachability crawl. Signs in as a seeded user on the fake backend, starts at Projects, follows every Sentinel link a person could click,
// and records for each page template the fewest clicks from Projects and the link text that got there. With --inventory it also writes what each page
// offers (headings, buttons, links), which is the raw material for the feature catalogue.
//
//   node tests/sentinel/e2e/serve-fake.cjs 4010 &        (fake backend)
//   ... next dev -p 3100 &                               (see tests/sentinel/e2e/browser.cjs for the environment)
//   NODE_PATH=$(npm root -g) node tests/sentinel/e2e/crawl.cjs --out crawl.json [--shots dir]
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = opt("out", "crawl.json");
const SHOTS = opt("shots", "");
const USER = opt("user", "A");
const START = "/sentinel/projects";
const IDS = require(path.join(__dirname, "ids.json"));
const TOKENS = { A: ["tok-a", IDS.A, "a@example.com"], B: ["tok-b", IDS.B, "b@example.com"], N: ["tok-n", IDS.N, "n@example.com"] };

const template = (u) => {
  const x = new URL(u, BASE);
  return x.pathname.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "/:id").replace(/\/$/, "") || "/";
};

(async () => {
  const browser = await chromium.launch();
  const [token, uid, email] = TOKENS[USER];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const now = Math.floor(Date.now() / 1000);
  const payload = { access_token: token, token_type: "bearer", expires_in: 31536000, expires_at: now + 31536000, refresh_token: "r-" + token, user: { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
  await ctx.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v); } catch {} }, ["zyntask-engage-session", JSON.stringify(payload)]);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  const pages = {}; // template -> { clicks, via: [link texts], url, inventory }
  const queue = [{ url: START, clicks: 0, via: [] }];
  const seen = new Set();
  let n = 0;
  while (queue.length && n < 60) {
    const cur = queue.shift();
    const t = template(cur.url);
    if (seen.has(t)) continue;
    seen.add(t);
    n++;
    try { await page.goto(BASE + cur.url, { waitUntil: "domcontentloaded", timeout: 45000 }); await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(600); } catch (e) { pages[t] = { clicks: cur.clicks, via: cur.via, url: cur.url, error: String(e.message).slice(0, 120) }; continue; }
    const info = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
      const txt = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90);
      const links = [...document.querySelectorAll("a[href]")].filter(vis).map((a) => ({ href: a.getAttribute("href"), text: txt(a) })).filter((l) => l.href && (l.href.startsWith("/sentinel") || l.href.startsWith("/api/sentinel")));
      const buttons = [...document.querySelectorAll("button, [role=button], summary")].filter(vis).map((b) => ({ text: txt(b), testid: b.getAttribute("data-testid") || "" })).filter((b) => b.text || b.testid);
      const heads = [...document.querySelectorAll("h1,h2,h3")].filter(vis).map((h) => txt(h)).slice(0, 25);
      return { title: document.title, final: location.pathname + location.search, links, buttons, heads };
    });
    pages[t] = { clicks: cur.clicks, via: cur.via, url: cur.url, final: info.final, heads: info.heads, buttons: info.buttons, links: info.links };
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, (t.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "root") + ".png"), fullPage: false }).catch(() => {}); }
    for (const l of info.links) {
      if (l.href.startsWith("/api/")) continue;
      const nt = template(l.href);
      if (!seen.has(nt) && nt.startsWith("/sentinel") && !queue.some((q) => template(q.url) === nt)) queue.push({ url: l.href, clicks: cur.clicks + 1, via: [...cur.via, l.text || l.href] });
    }
  }
  // Phase 2: every feature in the catalogue, found the way a person would - from Projects, clicking the links the crawl says lead to its page, then looking for it.
  const features = JSON.parse(fs.readFileSync(path.join(__dirname, "features.json"), "utf8"));
    const rows = [];
  for (const ft of features) {
    const pg = pages[ft.page];
    const row = { id: ft.id, name: ft.name, page: ft.page, kind: ft.kind, reachable: false, clicks: null, how: "", path: "" };
    if (!pg || pg.error) { row.how = "page is not reachable by any link or button"; rows.push(row); continue; }
    try {
      await page.goto(BASE + START, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
      for (const hop of pg.via) {
        const link = page.getByRole("link", { name: hop, exact: true }).first();
        await link.click({ timeout: 8000 });
        await page.waitForLoadState("domcontentloaded");
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(400);
      }
      const L = ft.locator;
      const loc = L.radio ? page.getByRole("radio", { name: new RegExp(L.radio, "i") }).first() : L.testid ? page.locator(`[data-testid="${L.testid}"]`).first() : L.button ? page.getByRole("button", { name: new RegExp(L.button, "i") }).first() : page.locator("h1,h2,h3,h4,summary,legend").filter({ hasText: new RegExp(L.heading, "i") }).first();
      await loc.waitFor({ state: "visible", timeout: 6000 });
      row.reachable = true;
      row.clicks = pg.clicks + (ft.kind === "control" ? 1 : 0);
      row.how = ft.kind === "control" ? "button or control on the page" : "shown on the page";
      row.path = ["Projects", ...pg.via, ...(ft.kind === "control" ? ["[" + (L.button || L.testid || L.heading || (L.radio ? "the unit buttons" : "")) + "]"] : [])].join(" > ");
    } catch { row.how = "not found on the page its link leads to"; row.path = ["Projects", ...(pg.via)].join(" > "); }
    rows.push(row);
  }
  fs.writeFileSync(OUT, JSON.stringify({ user: USER, base: BASE, start: START, pages, features: rows }, null, 2));
  const over = rows.filter((r) => !r.reachable || r.clicks > 3);
  console.log(`\nfeatures: ${rows.length}, reachable: ${rows.filter((r) => r.reachable).length}, max clicks: ${Math.max(...rows.filter((r) => r.reachable).map((r) => r.clicks))}, unreachable or over 3 clicks: ${over.length}`);
  for (const r of rows) console.log(`${r.reachable ? String(r.clicks).padStart(2) : " X"}  ${r.id.padEnd(20)} ${r.name.slice(0, 54).padEnd(54)} ${r.reachable ? "" : "<- " + r.how}`);
  console.log(`crawled ${Object.keys(pages).length} page templates -> ${OUT}`);
  for (const [t, p] of Object.entries(pages).sort((a, b) => a[1].clicks - b[1].clicks || a[0].localeCompare(b[0]))) console.log(`${String(p.clicks).padStart(2)}  ${t.padEnd(36)} via: ${p.via.join(" > ")}${p.error ? "  ERROR " + p.error : ""}`);
  await browser.close();
})();
