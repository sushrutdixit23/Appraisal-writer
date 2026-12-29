// Screenshots of the latest Sentinel build (main + PR 82 + PR 83, branch claude/sentinel-latest) on real companies from the report seed.
// node latest.cjs <outDir>   (npm run demo -- --real already serving on 3100)
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd()] }));
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const JSW = "40000000-0000-4000-8000-000000000027";
const LANCO = "40000000-0000-4000-8000-000000000014";
const PAGES = [
  ["01-projects", "/sentinel/projects"],
  ["02-overview-jsw", `/sentinel/projects/${JSW}`],
  ["03-statements-jsw", `/sentinel/statements?workspace=${JSW}`],
  ["04-kpi-jsw", `/sentinel/kpi?workspace=${JSW}`],
  ["05-peers-jsw", `/sentinel/analysis?workspace=${JSW}`],
  ["06-investigations-jsw", `/sentinel?workspace=${JSW}`],
  ["07-covenants-jsw", `/sentinel/covenants?workspace=${JSW}`],
  ["08-reviews-jsw", `/sentinel/reviews?workspace=${JSW}`],
  ["09-export-jsw", `/sentinel/export?workspace=${JSW}`],
  ["10-digest", "/sentinel/digest"],
  ["11-overview-lanco", `/sentinel/projects/${LANCO}`],
  ["12-statements-lanco", `/sentinel/statements?workspace=${LANCO}`],
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [size, w, h] of [["desktop", 1440, 900], ["phone", 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: size === "desktop" ? 1.5 : 2 });
    const page = await ctx.newPage();
    await page.goto("http://localhost:3100/sentinel/projects", { waitUntil: "networkidle", timeout: 240000 });
    await page.waitForURL(/\/sentinel\/sign-in/, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `00-sign-in-${size}.png`) });
    const open = page.getByTestId("sign-in-open");
    if (await open.count()) { await open.click(); await page.waitForTimeout(800); await page.screenshot({ path: path.join(out, `00-sign-in-popup-${size}.png`) }); await page.keyboard.press("Escape"); }
    await page.goto("http://localhost:3100/demo-signin", { waitUntil: "networkidle", timeout: 240000 });
    await page.waitForURL(/\/sentinel\/projects/, { timeout: 240000 });
    for (const [name, url] of PAGES) {
      try {
        await page.goto("http://localhost:3100" + url, { waitUntil: "networkidle", timeout: 240000 });
        await page.waitForTimeout(3000);
        await page.screenshot({ path: path.join(out, `${name}-${size}.png`), fullPage: true });
        console.log("shot", name, size, await page.title());
      } catch (e) { console.log("FAILED", name, size, e.message); }
    }
    await ctx.close();
  }
  await browser.close();
})();
