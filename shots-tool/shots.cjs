// Before/after screenshots for the Sentinel clean-up. Run from a checkout of one ref, with `npm run demo` already serving on 3100.
// node shots.cjs <outDir> [siteDir]
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd()] }));
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const site = process.argv[3];
const A = "10000000-0000-4000-8000-000000000001";
const PAGES = [
  ["projects", "/sentinel/projects"],
  ["overview", `/sentinel/projects/${A}`],
  ["statements", `/sentinel/statements?workspace=${A}`],
  ["kpi", `/sentinel/kpi?workspace=${A}`],
  ["reviews", `/sentinel/reviews?workspace=${A}`],
  ["export", `/sentinel/export?workspace=${A}`],
  ["portfolio", "/sentinel/portfolio"],
];
const SIZES = [["desktop", 1440, 900], ["phone", 390, 844]];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [size, w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    // a visitor with no account
    await page.goto("http://localhost:3100/sentinel/projects", { waitUntil: "networkidle", timeout: 180000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `visitor-${size}.png`) });
    await page.goto("http://localhost:3100/demo-signin", { waitUntil: "networkidle", timeout: 180000 });
    await page.waitForURL(/\/sentinel\/projects/, { timeout: 180000 });
    for (const [name, url] of PAGES) {
      try {
        await page.goto("http://localhost:3100" + url, { waitUntil: "networkidle", timeout: 240000 });
        await page.waitForTimeout(2500);
        await page.screenshot({ path: path.join(out, `${name}-${size}.png`), fullPage: size === "desktop" ? false : false });
        await page.evaluate(() => window.scrollTo(0, Math.min(900, document.body.scrollHeight)));
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(out, `${name}-${size}-2.png`) });
        console.log("shot", name, size);
      } catch (e) { console.log("FAILED", name, size, e.message); }
    }
    await ctx.close();
  }
  if (site) {
    for (const [size0, w, h] of [...SIZES, ["desktop-night", 1440, 900], ["phone-night", 390, 844]]) {
      const size = size0;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: size.includes("night") ? "dark" : "light" });
      const page = await ctx.newPage();
      await page.goto("http://localhost:8099/index.html", { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: path.join(out, `public-hero-${size}.png`) });
      for (const id of ["lanco", "sintex", "dhfl", "bajajfinserv"]) {
        await page.goto(`http://localhost:8099/index.html#${id}`, { waitUntil: "networkidle" });
        await page.reload({ waitUntil: "networkidle" });
        await page.waitForTimeout(1800);
        await page.locator("#walk").screenshot({ path: path.join(out, `public-walk-${id}-${size}.png`) });
      }
      await page.locator("#test").screenshot({ path: path.join(out, `public-backtest-${size}.png`) });
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      console.log("public page scrollWidth at", w, "=", sw);
      await ctx.close();
    }
  }
  await browser.close();
})();
