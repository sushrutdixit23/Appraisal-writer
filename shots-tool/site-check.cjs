// The final site check: every Sentinel page and the public page, on desktop and phone, with screenshots and an automatic report of console errors,
// page errors, failed requests, pages wider than the phone, broken images and error text on the page.
// node site-check.cjs <outDir>   (npm run demo -- --real serving on 3100; the public page served on 8080)
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd()] }));
const fs = require("fs");
const path = require("path");
const out = process.argv[2];
const id = (n) => `40000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const JSW = id(27), DHFL = id(5), FUT = id(6), LANCO = id(14);
const APP = [
  ["a01-home", "/sentinel/home"],
  ["a02-projects", "/sentinel/projects"],
  ["a03-new-project", "/sentinel/new-project"],
  ["a04-overview-jsw", `/sentinel/projects/${JSW}`],
  ["a05-import-jsw", `/sentinel/projects/${JSW}/import`],
  ["a06-settings-jsw", `/sentinel/projects/${JSW}/settings`],
  ["a07-statements-jsw", `/sentinel/statements?workspace=${JSW}`],
  ["a08-credit-jsw", `/sentinel/credit?workspace=${JSW}`],
  ["a09-kpi-jsw", `/sentinel/kpi?workspace=${JSW}`],
  ["a10-analysis-jsw", `/sentinel/analysis?workspace=${JSW}`],
  ["a11-investigations-jsw", `/sentinel?workspace=${JSW}`],
  ["a12-covenants-jsw", `/sentinel/covenants?workspace=${JSW}`],
  ["a13-reviews-jsw", `/sentinel/reviews?workspace=${JSW}`],
  ["a14-export-jsw", `/sentinel/export?workspace=${JSW}`],
  ["a15-add-period-jsw", `/sentinel/add-period?workspace=${JSW}`],
  ["a16-data-entry-jsw", `/sentinel/data-entry?workspace=${JSW}`],
  ["a17-overview-dhfl", `/sentinel/projects/${DHFL}`],
  ["a18-kpi-dhfl", `/sentinel/kpi?workspace=${DHFL}`],
  ["a19-performance-future", `/sentinel/performance?workspace=${FUT}`],
  ["a20-overview-lanco", `/sentinel/projects/${LANCO}`],
  ["a21-digest", "/sentinel/digest"],
  ["a22-alerts", "/sentinel/alerts"],
  ["a23-warning-list", "/sentinel/warning-list"],
  ["a24-portfolio", "/sentinel/portfolio"],
  ["a25-calendar", "/sentinel/calendar"],
  ["a26-executive", "/sentinel/executive"],
  ["a27-results", "/sentinel/results"],
  ["a28-calibration", "/sentinel/calibration"],
  ["a29-not-found", "/sentinel/no-such-page"],
];
const ERROR_TEXT = /Application error|Unhandled Runtime Error|Something went wrong|TypeError|ReferenceError|undefined is not|NaN|\[object Object\]|Infinity%/;

async function inspect(page, base, url, name, size, report) {
  const issues = [];
  const onConsole = (m) => { if (m.type() === "error") issues.push(`console: ${m.text().slice(0, 240)}`); };
  const onError = (e) => issues.push(`page error: ${String(e.message).slice(0, 240)}`);
  const onResponse = (r) => { const s = r.status(); if (s >= 400 && !/favicon|__nextjs|_next\/webpack-hmr/.test(r.url())) issues.push(`HTTP ${s}: ${r.url().replace(base, "").slice(0, 160)}`); };
  page.on("console", onConsole); page.on("pageerror", onError); page.on("response", onResponse);
  try {
    await page.goto(base + url, { waitUntil: "networkidle", timeout: 240000 });
    await page.waitForTimeout(2500);
    const facts = await page.evaluate((re) => {
      const r = new RegExp(re);
      const text = document.body.innerText;
      const wide = document.documentElement.scrollWidth - window.innerWidth;
      const offenders = wide > 1 ? [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed")
        .filter((el) => !el.closest("[style*='overflow'], table, pre")).slice(0, 4).map((el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? "[" + el.getAttribute("data-testid") + "]" : ""} "${(el.innerText || "").slice(0, 40).replace(/\s+/g, " ")}"`) : [];
      const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute("src"));
      const m = text.match(r);
      const emptyList = [...document.querySelectorAll("button, a")].filter((b) => !(b.innerText || "").trim() && !b.getAttribute("aria-label") && !b.getAttribute("aria-labelledby") && !b.getAttribute("title") && !b.querySelector("img[alt], svg[aria-label]") && b.offsetParent);
      const emptyButtons = emptyList.length;
      const emptyWhat = emptyList.slice(0, 4).map((b) => b.outerHTML.slice(0, 160));
      return { wide, offenders, broken, errorText: m ? text.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " ") : null, title: document.title, emptyButtons, emptyWhat, h1: document.querySelector("h1")?.innerText ?? null };
    }, ERROR_TEXT.source);
    if (facts.wide > 1) issues.push(`wider than the screen by ${facts.wide}px: ${facts.offenders.join("; ")}`);
    if (facts.broken.length) issues.push(`broken images: ${facts.broken.join(", ")}`);
    if (facts.errorText) issues.push(`error text: ...${facts.errorText}...`);
    if (facts.emptyButtons) issues.push(`${facts.emptyButtons} button(s) or link(s) with no name: ${facts.emptyWhat.join(" ;; ")}`);
    if (!facts.h1) issues.push("no h1");
    await page.screenshot({ path: path.join(out, `${name}-${size}.png`), fullPage: true });
    report.push({ name, size, url, title: facts.title, h1: facts.h1, issues });
    console.log(issues.length ? "ISSUES" : "ok", name, size, issues.join(" | "));
  } catch (e) {
    report.push({ name, size, url, issues: [`did not load: ${e.message.slice(0, 200)}`] });
    console.log("FAILED", name, size, e.message.slice(0, 200));
  }
  page.off("console", onConsole); page.off("pageerror", onError); page.off("response", onResponse);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const report = [];
  const browser = await chromium.launch();
  for (const [size, w, h] of [["desktop", 1440, 900], ["phone", 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5 });
    const page = await ctx.newPage();
    // The public page and every page it links to.
    await inspect(page, "http://localhost:8080", "/", "p01-public", size, report);
    const links = await page.$$eval("a[href]", (as) => as.map((a) => a.href)).catch(() => []);
    for (const href of [...new Set(links)]) {
      if (href.startsWith("http://localhost:8080")) {
        if (/#/.test(href) && href.split("#")[0].replace(/\/$/, "") === "http://localhost:8080") continue;
        const r = await page.request.get(href).catch(() => null);
        if (!r || r.status() >= 400) report.push({ name: "p01-public", size, url: href, issues: [`broken link: ${href} (${r ? r.status() : "no answer"})`] });
      } else report.push({ name: "p01-public", size, url: href, issues: [], note: "external link, not fetched" });
    }
    // Signed out, then every app page signed in.
    await inspect(page, "http://localhost:3100", "/sentinel/sign-in", "a00-sign-in", size, report);
    await page.goto("http://localhost:3100/demo-signin", { waitUntil: "networkidle", timeout: 240000 });
    await page.waitForURL(/\/sentinel\/projects/, { timeout: 240000 });
    for (const [name, url] of APP) await inspect(page, "http://localhost:3100", url, name, size, report);
    // Night mode on two busy pages.
    await page.emulateMedia({ colorScheme: "dark" });
    await inspect(page, "http://localhost:8080", "/", "n00-public-dark", size, report);
    for (const [name, url] of [["n01-overview-jsw-dark", `/sentinel/projects/${JSW}`], ["n02-warning-list-dark", "/sentinel/warning-list"]]) await inspect(page, "http://localhost:3100", url, name, size, report);
    await page.emulateMedia({ colorScheme: "light" });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 1));
  const bad = report.filter((r) => r.issues.length);
  console.log(`\n${report.length} checks, ${bad.length} with issues`);
})();
