"use client";
export const dynamic = "force-dynamic";

// Sentinel - Credit. Can this borrower pay the bank back, read from its own annual report: when its borrowings fall due, what its cash covers, how much is
// left after capex, interest and repayments, and what sits off the balance sheet (contingent liabilities, lending to related parties). The figures are worked
// out in lib/credit/view.ts; this page only draws them. Every chart starts at zero, every note figure carries its page, and a figure the report does not
// print shows as not read, never as zero.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { sortWorkspaces, workspaceOptionLabel } from "../lib/access";
import { buildCreditView, type ExposureYear } from "../lib/credit/view";
import { biggestMover, dupontYears, PART_NAME, type DuPontYear } from "../lib/credit/dupontView";
import type { CovenantRow } from "../lib/covenants";
import { StressTest } from "./StressTest";
import { useDisplayUnit } from "../lib/displayUnit";
import { signInHref } from "../lib/session";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { useSelectedWorkspace } from "../lib/useSelectedWorkspace";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { StatTile } from "../lib/viz/StatTile";
import { Waterfall } from "../lib/viz/Waterfall";

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", color: T.ink, margin: "2.2rem 0 0.4rem" }}>{children}</h2>
);
const Lead = ({ children }: { children: React.ReactNode }) => <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "0 0 1rem", maxWidth: 760, lineHeight: 1.5 }}>{children}</p>;
const Missing = ({ children }: { children: React.ReactNode }) => (
  <p data-testid="credit-missing" style={{ fontSize: "0.88rem", color: T.inkSoft, background: T.card, border: `1px dashed ${T.rule}`, borderRadius: 3, padding: "0.8rem 1rem", maxWidth: 760 }}>{children}</p>
);

/** A cover figure in words as well as colour: the word carries the meaning, the colour only repeats it. */
function coverWord(v: number | null): { word: string; colour: string } {
  if (v == null) return { word: "not read", colour: T.inkSoft };
  if (v >= 1.2) return { word: "covers it", colour: T.green };
  if (v >= 1) return { word: "only just covers it", colour: T.ochre };
  return { word: "falls short", colour: T.oxblood };
}

export default function CreditPage() {
  const router = useRouter();
  const du = useDisplayUnit();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [userId, setUserId] = useState("");
  const [statements, setStatements] = useState<FinancialStatement[]>([]);
  const [covenants, setCovenants] = useState<CovenantRow[]>([]);
  const [selectedId, setSelectedId] = useSelectedWorkspace(workspaces.map((w) => w.id));

  useEffect(() => {
    (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push(signInHref());
        return;
      }
      const { data: wsData, error: wsError } = await supabase.from("sentinel_workspaces").select("*");
      if (wsError) {
        setError(wsError.message);
        setLoading(false);
        return;
      }
      const ws = sortWorkspaces((wsData ?? []) as Workspace[], sessionData.session.user.id);
      setUserId(sessionData.session.user.id);
      setWorkspaces(ws);
      const { data: stmtData, error: stmtError } = await supabase.from("sentinel_statements").select("*").in("workspace_id", ws.map((w) => w.id));
      if (stmtError) setError(stmtError.message);
      else setStatements((stmtData ?? []) as FinancialStatement[]);
      // The covenants the analyst entered, for the stress test. Only the owner can read them; an error leaves the test without covenants.
      const { data: covData } = await supabase.from("sentinel_covenants").select("*").in("workspace_id", ws.map((w) => w.id));
      setCovenants((covData ?? []) as CovenantRow[]);
      setLoading(false);
    })();
  }, [router]);

  if (loading) return <p style={{ color: T.inkSoft }}>Loading Sentinel...</p>;
  if (error) return <p style={{ color: T.ink }}>Could not load data: {error}</p>;
  if (workspaces.length === 0) {
    return (
      <div>
        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Credit</h1>
        <p style={{ fontSize: "0.9rem", color: T.inkSoft, marginTop: "0.8rem" }}>No companies yet. Create one with + New project first.</p>
      </div>
    );
  }

  const selected = workspaces.find((w) => w.id === selectedId) ?? workspaces[0];
  const v = buildCreditView(selected, statements);
  const unit = du.ownLabel(selected.currency_unit);
  const own = (x: number) => du.fromCompany(x, selected.currency_unit);
  const amt = (x: number | null | undefined) => (x == null ? "not read" : own(x).toLocaleString("en-IN", { maximumFractionDigits: 0 }));
  const pctOf = (x: number | null) => (x == null ? "not read" : `${(x * 100).toFixed(1)}%`);
  const times = (x: number | null) => (x == null ? "not read" : `${x.toFixed(2)}x`);
  const wall = v.wall;
  const coverage = wall && wall.within_year > 0 && v.cash != null ? (v.cash + Math.max(0, v.cfo ?? 0)) / wall.within_year : null;
  const cash = coverWord(v.dscr?.cash ?? null);
  const classic = coverWord(v.dscr?.classic ?? null);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", color: T.ink, margin: 0 }}>Credit</h1>
          <p style={{ fontSize: "0.95rem", color: T.inkSoft, margin: "0.4rem 0 0", maxWidth: 720 }}>
            Can {selected.company_name} repay its lenders? Read from its {v.basis ?? "own"} statements{v.latest ? ` for ${v.latest.label}` : ""} and the notes of its annual report. Amounts in {unit}.
          </p>
        </div>
        <label style={{ fontSize: "0.85rem", color: T.inkSoft }}>
          Company{" "}
          <select aria-label="Company" value={selected.id} onChange={(e) => setSelectedId(e.target.value)} style={{ marginLeft: 6, padding: "0.3rem" }}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{workspaceOptionLabel(w, userId)}</option>
            ))}
          </select>
        </label>
      </div>

      {!v.latest && <Missing>No annual statement yet. Import the annual report on Import files to see this page.</Missing>}

      {v.latest && v.lender && (
        <>
          <H2>When money falls due, in and out</H2>
          <Lead>
            A lender borrows short and lends long. The RBI makes it print, bucket by bucket, what falls due to it (loans and investments) and what it owes (deposits and
            borrowings). A gap in the early buckets has to be refinanced; it is how DHFL and IL&amp;FS ran out of cash.
          </Lead>
          {v.gap ? (
            <div data-testid="alm-gap">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.8rem", marginBottom: "1rem" }}>
                <StatTile index={0} label="Owed within a year" value={amt(v.gap.within_year.out)} note="deposits and borrowings falling due" />
                <StatTile index={1} label="Due in within a year" value={amt(v.gap.within_year.in)} note="loans and investments maturing" />
                <StatTile index={2} label="Gap within a year" value={amt(v.gap.within_year.gap)} note={v.gap.within_year.gap < 0 ? `${Math.round(-v.gap.within_year.share * 100)}% of what falls due is not covered` : "what falls in covers what falls due"} formula="due in within a year - owed within a year, from the maturity pattern" />
                <StatTile index={3} label="Capital adequacy (CRAR)" value={v.lender_ratios?.crar != null ? `${v.lender_ratios.crar.toFixed(2)}%` : "not read"} note={v.lender_ratios?.crar != null ? `as printed, page ${v.lender_ratios.page}` : null} />
              </div>
              <ColumnChart data={v.gap.labels.map((l, i) => ({ label: l, value: own(v.gap!.cumulative[i]) }))} ariaLabel={`${selected.company_name}: what falls in less what falls due, added up bucket by bucket`} unitHeader={unit} seriesLabel="Cumulative gap" caption={`What falls in less what falls due, added up from the first bucket. From the maturity pattern on page ${v.gap.page}. ${v.gap.unit_note} Within a month the gap is ${amt(v.gap.within_month.gap)}. The table leaves out cash in hand and undrawn bank lines, which the RBI's full liquidity statement counts.${v.gap.short_rows.length ? ` ${v.gap.short_rows.join(", ")} is printed one figure short; its figures are read in printed order, which counts its money as due as early as the page allows.` : ""}`} />
            </div>
          ) : (
            <Missing>{v.gap_missing}</Missing>
          )}
          {v.lender_ratios && (v.lender_ratios.gnpa != null || v.lender_ratios.nnpa != null) && (
            <p style={{ fontSize: "0.85rem", color: T.inkSoft, marginTop: "0.8rem" }}>
              Bad loans as printed (page {v.lender_ratios.page}):{v.lender_ratios.gnpa != null ? ` gross ${v.lender_ratios.gnpa.toFixed(2)}%` : ""}{v.lender_ratios.gnpa != null && v.lender_ratios.nnpa != null ? "," : ""}{v.lender_ratios.nnpa != null ? ` net ${v.lender_ratios.nnpa.toFixed(2)}%` : ""}. The debt wall and debt service cover are for operating companies, so they are not drawn for a lender.
            </p>
          )}
        </>
      )}

      {v.latest && !v.lender && (
        <>
          <H2>When borrowings fall due</H2>
          <Lead>The borrowings the company says fall due in each period, from the maturity table in its notes, against the cash it holds and the cash its business made in the year.</Lead>
          {wall ? (
            <div data-testid="debt-wall">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.8rem", marginBottom: "1rem" }}>
                <StatTile index={0} label="Due within 12 months" value={amt(wall.within_year)} note={`${(wall.due_within_year_share * 100).toFixed(0)}% of the borrowings in the table`} />
                <StatTile index={1} label="Cash on the balance sheet" value={amt(v.cash)} />
                <StatTile index={2} label="Operating cash in the year" value={amt(v.cfo)} />
                <StatTile index={3} label="Cash and a year's cash cover" value={coverage == null ? "not read" : `${coverage.toFixed(2)}x`} note={coverage == null ? null : coverage >= 1 ? "of what falls due in 12 months: covered" : "of what falls due in 12 months: short"} formula="(cash + operating cash, if positive) / borrowings due within 12 months" />
              </div>
              <ColumnChart data={wall.labels.map((l, i) => ({ label: l, value: own(wall.values[i]) }))} ariaLabel={`${selected.company_name}: borrowings falling due in each period`} unitHeader={unit} seriesLabel="Borrowings due" caption={`From the maturity table on page ${wall.page}${wall.year ? `, as at March ${wall.year}` : ""}. ${wall.unit_note} The table adds up to ${amt(wall.total)}${wall.balance_sheet_debt != null ? `, against borrowings of ${amt(wall.balance_sheet_debt)} on the balance sheet (a maturity table can include interest still to be paid)` : ""}.`} />
            </div>
          ) : (
            <Missing>{v.wall_missing}</Missing>
          )}

          <H2>From EBITDA to what is left</H2>
          <Lead>What the year&apos;s earnings turned into as cash, and what was left after capital spending, finance costs and the borrowings due in the next twelve months.</Lead>
          {v.bridge ? (
            <div data-testid="cash-bridge">
              <Waterfall bridge={{ ...v.bridge, steps: v.bridge.steps.map((s) => ({ ...s, value: own(s.value) })) }} ariaLabel={`${selected.company_name}: from EBITDA to what is left`} unitHeader={unit} />
            </div>
          ) : (
            <Missing>EBITDA or the operating cash flow was not read for {v.latest.label}, so the cash bridge cannot be drawn.</Missing>
          )}

          <H2>Debt service cover</H2>
          <Lead>Whether a year&apos;s cash pays the interest and the borrowings that fall due in the next twelve months. Below 1 means the company has to refinance or sell something.</Lead>
          <div data-testid="dscr" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.8rem", maxWidth: 760 }}>
            <StatTile index={0} label="Cash cover" value={times(v.dscr?.cash ?? null)} note={v.dscr?.cash == null ? null : cash.word} formula="operating cash / (finance costs + borrowings due within 12 months)" />
            <StatTile index={1} label="Profit cover" value={times(v.dscr?.classic ?? null)} note={v.dscr?.classic == null ? null : classic.word} formula="(profit after tax + depreciation + finance costs) / (finance costs + borrowings due within 12 months)" />
          </div>
          {v.dscr && v.dscr.due == null && <p style={{ fontSize: "0.82rem", color: T.inkSoft, marginTop: "0.6rem" }}>Not read: the borrowings due within twelve months come from the maturity table, which was not found for this report.</p>}

          <StressTest
            statement={[...statements].filter((s) => s.workspace_id === selected.id && s.period_type === "FY" && s.basis === v.basis).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0] ?? null}
            covenants={covenants.filter((c) => c.workspace_id === selected.id)}
            workspaceId={selected.id}
            canEditCovenants={selected.owner_id === userId}
            amt={amt}
            unit={unit}
            today={new Date().toISOString().slice(0, 10)}
          />
        </>
      )}

      {v.latest && <DuPontSection years={dupontYears(statements, selected.id, v.basis)} lender={v.lender} basis={v.basis} />}

      {v.latest && (
        <>
          <H2>Off the balance sheet</H2>
          <Lead>What the company could owe if disputes go against it, and what it lent to or guaranteed for companies it is tied to, as a share of its net worth. Neither is in its debt.</Lead>
          <ExposureTable rows={v.exposure} amt={amt} pct={pctOf} />
          {v.sources.length > 0 && (
            <p style={{ fontSize: "0.8rem", color: T.inkSoft, marginTop: "1rem" }}>
              From the annual report: {v.sources.map((s) => `${s.what.toLowerCase()} on page ${s.page}`).join("; ")}.
            </p>
          )}
          {!v.notes_read && <Missing>No annual report has been read for this company yet. Import its PDF on Import files to see what it prints in its notes.</Missing>}
        </>
      )}
    </div>
  );
}

/** Return on equity taken apart, year by year: margin x asset turnover x leverage. */
function DuPontSection({ years, lender, basis }: { years: DuPontYear[]; lender: boolean; basis: string | null }) {
  const cell: React.CSSProperties = { padding: "0.45rem 0.7rem", borderTop: `1px solid ${T.rule}`, fontSize: "0.85rem", textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const head: React.CSSProperties = { ...cell, borderTop: "none", fontWeight: 600 };
  const last = years[years.length - 1];
  const prev = years[years.length - 2];
  const mover = last && prev ? biggestMover(prev, last) : null;
  const rows: { name: string; get: (y: DuPontYear) => string }[] = [
    { name: "Net margin (profit / revenue)", get: (y) => `${(y.net_margin * 100).toFixed(1)}%` },
    { name: "Asset turnover (revenue / average assets)", get: (y) => `${y.asset_turnover.toFixed(2)}x` },
    { name: "Leverage (average assets / average equity)", get: (y) => `${y.equity_multiplier.toFixed(2)}x` },
    { name: "Return on equity", get: (y) => `${(y.return_on_equity * 100).toFixed(1)}%` },
  ];
  return (
    <>
      <H2>Where the return on equity comes from</H2>
      <Lead>
        Return on equity is the margin on sales, times how much revenue each rupee of assets brings in, times how many rupees of assets each rupee of the owners&apos; money carries.
        A return that rises only because leverage rose is borrowed{lender ? "; for a lender, leverage is the business, so watch it against capital adequacy" : ""}.
      </Lead>
      {years.length === 0 ? (
        <Missing>Revenue, profit, total assets and equity are needed for at least one full year{basis ? ` on the ${basis} basis` : ""} to take the return apart.</Missing>
      ) : (
        <div data-testid="dupont" style={{ overflowX: "auto", maxWidth: 860 }}>
          <table style={{ borderCollapse: "collapse", width: "100%", background: T.card, border: `1px solid ${T.rule}` }}>
            <thead>
              <tr>
                <th scope="col" style={{ ...head, textAlign: "left" }}>{basis ? `${basis[0].toUpperCase()}${basis.slice(1)}` : "Year"}</th>
                {years.map((y) => <th key={y.label} scope="col" style={head}>{y.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name} style={i === rows.length - 1 ? { fontWeight: 600 } : undefined}>
                  <th scope="row" style={{ ...cell, textAlign: "left", fontWeight: i === rows.length - 1 ? 600 : 500 }}>{r.name}</th>
                  {years.map((y) => <td key={y.label} style={cell}>{r.get(y)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p data-testid="dupont-mover" style={{ fontSize: "0.82rem", color: T.inkSoft, margin: "0.6rem 0 0", lineHeight: 1.5 }}>
            {mover && prev && last
              ? `From ${prev.label} to ${last.label}, return on equity went from ${(prev.return_on_equity * 100).toFixed(1)}% to ${(last.return_on_equity * 100).toFixed(1)}%, and ${PART_NAME[mover.part]} moved it most (${mover.up ? "up" : "down"}, about ${Math.round(mover.share * 100)}% of the change).`
              : last && prev
                ? `A loss or negative equity in ${prev.label} or ${last.label} means the change cannot be split between the three parts.`
                : "One year on file: a second year shows which part moved the return."}
            {" "}Profit is the year&apos;s profit as printed, including any share of minority holders; averages use the year before where it is on file.
          </p>
        </div>
      )}
    </>
  );
}

function ExposureTable({ rows, amt, pct }: { rows: ExposureYear[]; amt: (x: number | null) => string; pct: (x: number | null) => string }) {
  const th: React.CSSProperties = { textAlign: "right", fontWeight: 600, fontSize: "0.78rem", color: T.inkSoft, padding: "0.45rem 0.7rem", borderBottom: `1px solid ${T.rule}` };
  const td: React.CSSProperties = { textAlign: "right", padding: "0.45rem 0.7rem", borderBottom: `1px solid ${T.rule}`, fontSize: "0.88rem" };
  const share = (x: number | null, nw: number | null, v: number | null) => nw != null && nw <= 0 && v != null ? <span style={{ color: T.oxblood, fontWeight: 600 }}>net worth below zero</span> : <span style={{ color: x == null ? T.inkSoft : x >= 0.25 ? T.oxblood : x >= 0.1 ? T.ochre : T.ink, fontWeight: x != null && x >= 0.1 ? 600 : 400 }}>{pct(x)}{x != null && x >= 0.25 ? " (high)" : x != null && x >= 0.1 ? " (worth a look)" : ""}</span>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table data-testid="exposure" style={{ borderCollapse: "collapse", background: T.card, border: `1px solid ${T.rule}`, minWidth: 620 }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>Year</th>
            <th style={th}>Net worth</th>
            <th style={th}>Contingent liabilities</th>
            <th style={th}>Of net worth</th>
            <th style={th}>Lent to or guaranteed for related parties</th>
            <th style={th}>Of net worth</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.period_end} data-period={r.label}>
              <td style={{ ...td, textAlign: "left", fontWeight: 600 }}>{r.label}</td>
              <td style={td}>{amt(r.net_worth)}</td>
              <td style={td}>{amt(r.contingent)}</td>
              <td style={td}>{share(r.contingent_share, r.net_worth, r.contingent)}</td>
              <td style={td}>{amt(r.related)}</td>
              <td style={td}>{share(r.related_share, r.net_worth, r.related)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0.5rem 0 0" }}>
        10% and 25% of net worth are starting assumptions, not calibrated. A figure above three times net worth is shown as not read, because it is far more often a misread than a fact.
      </p>
    </div>
  );
}
