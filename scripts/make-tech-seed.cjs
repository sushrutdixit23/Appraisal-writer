/* eslint-disable @typescript-eslint/no-require-imports */
// Builds tests/sentinel/e2e/tech-seed.json: a real listed tech company for the end-to-end walk. TCS's real FY26/FY25 standalone and consolidated figures (hand-checked
// against the filing, in data/reference-universe and tests/sentinel/fixtures), the readings of its real FY26 note pages and auditor's report, and Infosys the same way,
// with Wipro, HCLTech and Tech Mahindra as reference peers. Needs `npm run test:sentinel` to have compiled the library first.
//
//   node scripts/make-tech-seed.cjs            then   SENTINEL_FAKE_EXTRA=tests/sentinel/e2e/tech-seed.json npm run demo
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.join(__dirname, "..");
const lib = path.join(root, "node_modules/.cache/sentinel-tests/app/sentinel/lib");
const { buildSeedCompany } = require(path.join(lib, "referenceSeed.js"));
const { readAnnualNotes, serialiseNotes } = require(path.join(lib, "autofill/notes/index.js"));
const { runAnnualReportChecks, serialiseChecks } = require(path.join(lib, "autofill/annualChecks.js"));

const fx = path.join(root, "tests/sentinel/fixtures");
const ref = path.join(root, "data/reference-universe");
const A = "00000000-0000-4000-8000-00000000000a";
const id = (n) => `30000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const pagesOf = (co) => {
  const byNum = new Map();
  for (const f of fs.readdirSync(path.join(fx, "notes")).filter((x) => x.endsWith(`-${co}.json`))) for (const p of JSON.parse(fs.readFileSync(path.join(fx, "notes", f), "utf8"))) byNum.set(p.num, p);
  return [...byNum.values()].sort((a, b) => a.num - b.num);
};
const csv = (dir, f) => fs.readFileSync(path.join(dir, f), "utf8");
const own = { owner_id: A, is_public_reference: false };
const refc = { owner_id: null, is_public_reference: true };
const wsRow = (n, name, extra) => ({ id: id(n), company_name: name, sector: "technology", industry: "IT services", fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", ...{}, comparison_basis: "consolidated", ticker: null, bse_code: null, ...extra });
const tables = { sentinel_workspaces: [], sentinel_statements: [], sentinel_covenants: [] };
const add = (wsid, rows, extra = {}) => { for (const r of rows) tables.sentinel_statements.push({ ...r, id: crypto.randomUUID(), workspace_id: wsid, review_cycle_id: null, ...extra(r) }); };

// TCS: standalone (the fixture CSV) and consolidated (the reference file), both FY26 and FY25.
const entry = (name, basis, file, source) => ({ company_name: name, sector: "technology", industry: "IT services", unit: "INR_CRORE", basis, csv: file, source });
const tcsS = buildSeedCompany(entry("TCS", "standalone", "tcs-standalone-fy26-fy25.csv", "TCS Integrated Annual Report 2025-26, standalone"), csv(fx, "tcs-standalone-fy26-fy25.csv"));
const tcsC = buildSeedCompany(entry("TCS", "consolidated", "tcs-consolidated.csv", "TCS Integrated Annual Report 2025-26, consolidated"), csv(ref, "tcs-consolidated.csv"));
const tcsNotes = serialiseNotes(readAnnualNotes(pagesOf("tcs")));
const tcsChecks = serialiseChecks(runAnnualReportChecks(JSON.parse(fs.readFileSync(path.join(fx, "auditor-report-tcs.json"), "utf8"))));
tables.sentinel_workspaces.push(wsRow(1, "Tata Consultancy Services", { ...own, comparison_basis: "consolidated", ticker: "TCS", bse_code: "532540" }));
// The note pages kept for TCS are from the CONSOLIDATED statements; the auditor's report kept is the STANDALONE one. Each is attached to the statement it belongs to.
add(id(1), tcsS.rows, (r) => (r.period_label === "FY26" ? { annual_report_checks: tcsChecks } : {}));
add(id(1), tcsC.rows, (r) => (r.period_label === "FY26" ? { annual_report_notes: tcsNotes } : {}));

// Infosys: standalone, with its notes and auditor's report.
const infS = buildSeedCompany(entry("Infosys", "standalone", "infosys-standalone-fy26-fy25-incl-unbilled.csv", "Infosys Annual Report 2025-26, standalone"), csv(fx, "infosys-standalone-fy26-fy25-incl-unbilled.csv"));
const infNotes = serialiseNotes(readAnnualNotes(pagesOf("infosys")));
const infChecks = serialiseChecks(runAnnualReportChecks(JSON.parse(fs.readFileSync(path.join(fx, "auditor-report-infosys.json"), "utf8"))));
tables.sentinel_workspaces.push(wsRow(2, "Infosys", { ...own, comparison_basis: "standalone", ticker: "INFY", bse_code: "500209" }));
add(id(2), infS.rows, (r) => (r.period_label === "FY26" ? { annual_report_notes: infNotes, annual_report_checks: infChecks } : {}));

// Tech Mahindra and Wipro: the two FY26 reports with findings, as owned projects so the findings can be walked through; HCLTech as a public reference peer.
const manifest = JSON.parse(csv(ref, "manifest.json"));
const peer = (n, e, co, owned) => {
  const c = buildSeedCompany(e, csv(ref, e.csv));
  tables.sentinel_workspaces.push(wsRow(n, e.company_name, { ...(owned ? own : refc), comparison_basis: e.basis, currency_unit: e.unit }));
  add(id(n), c.rows, (r) => (owned && co && r.period_label === "FY26" ? { annual_report_notes: serialiseNotes(readAnnualNotes(pagesOf(co))) } : {}));
};
const by = (name) => manifest.find((m) => m.company_name.toLowerCase().includes(name));
peer(3, by("tech mahindra"), "tml", true);
peer(4, by("wipro"), "wipro", true);
peer(5, by("hcl"), "hcl", false);

// Covenants a lender might hold on TCS (illustrative limits; TCS has almost no debt, so they show a wide headroom).
tables.sentinel_covenants.push({ id: crypto.randomUUID(), workspace_id: id(1), owner_id: A, name: "Working capital line", metric: "current_ratio", comparator: "min", limit_value: 1.5, next_test_date: "2027-03-31", notes: "Illustrative limit" });
tables.sentinel_covenants.push({ id: crypto.randomUUID(), workspace_id: id(1), owner_id: A, name: "Interest cover floor", metric: "interest_cover", comparator: "min", limit_value: 3, next_test_date: null, notes: "Illustrative limit" });

fs.writeFileSync(path.join(root, "tests/sentinel/e2e/tech-seed.json"), JSON.stringify({ tables, ids: { tcs: id(1), infosys: id(2), tml: id(3), wipro: id(4), hcl: id(5) } }, null, 1));
console.log("wrote tech-seed.json:", tables.sentinel_workspaces.map((w) => w.company_name).join(", "), "-", tables.sentinel_statements.length, "statements");
