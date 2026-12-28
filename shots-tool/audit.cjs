// Brand audit: home pages of tools credit analysts use, plus the brand boards in mock/brand.
// node audit.cjs <outDir>
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const SITES = [
  ["bloomberg", "https://www.bloomberg.com/professional/products/bloomberg-terminal/"],
  ["moodys", "https://www.moodys.com/"],
  ["crisil", "https://www.crisil.com/"],
  ["screener", "https://www.screener.in/"],
  ["daloopa", "https://daloopa.com/"],
  ["koyfin", "https://www.koyfin.com/"],
  ["tijori", "https://www.tijorifinance.com/"],
  ["fiscal", "https://fiscal.ai/"],
];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
  for (const [name, url] of SITES) {
    if (fs.existsSync(path.join(out, `${name}.png`))) continue;
    const page = await ctx.newPage();
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForTimeout(6000);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
      console.log("shot", name);
    } catch (e) { console.log("FAILED", name, e.message); }
    await page.close();
  }
  const dir = path.join(process.cwd(), "mock", "brand");
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir).filter((f) => f.startsWith("s-") && f.endsWith(".html"))) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
      await page.goto("file://" + path.join(dir, f), { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(out, f.replace(".html", ".png")), fullPage: false });
      console.log("board", f);
      await page.close();
    }
  }
  await browser.close();
})();
