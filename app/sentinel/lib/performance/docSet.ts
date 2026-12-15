// Sentinel - every document-based performance view for one company, built the same way the Performance tabs build them, so the
// workbook and the Power BI kit show the figures the screen shows. buildDocSet is pure (tests feed it made-up facts);
// loadDocSet reads the facts server side. A view with no documents on file is null, never an empty shell.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocFinding } from "../docs/types";
import type { FacilityRow } from "../facilities";
import type { FinancialStatement, Workspace } from "../types";
import { buildBankMonthly, type BankMonthly } from "./bank";
import { buildGstBridge, type GstYear } from "./gstBridge";
import { buildGstr1Monthly, type Gstr1Monthly } from "./gstr1";
import type { StatementDays } from "./conduct";
import { loadBankDays, loadDocFacts } from "./load";
import { buildGstMonthly, type GstMonthly, type StoredFact } from "./monthly";
import { buildStockMonthly, type StockMonthly } from "./stock";
import { buildStoreMis, type StoreMis } from "./stores";

export const DOC_TYPES = ["gstr3b", "stock_statement", "bank_statement", "gstr1", "store_mis"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export type DocFacts = Partial<Record<DocType, StoredFact[]>>;

export type DocSet = {
  gst: GstMonthly | null;
  bridge: { years: GstYear[]; findings: DocFinding[] } | null;
  stock: StockMonthly | null;
  bank: BankMonthly | null;
  gstr1: Gstr1Monthly | null;
  stores: StoreMis | null;
};

type Ws = Pick<Workspace, "id" | "currency_unit" | "fiscal_year_start_month" | "comparison_basis">;

/** `facilities` are the caller's own facility terms: with them the stock view also works out drawing power (lib/facilities.ts).
 * `bankDays` are the bank statements' daily balances: with them the bank view also checks account conduct (conduct.ts). */
export function buildDocSet(facts: DocFacts, workspace: Ws, statements: FinancialStatement[], facilities: FacilityRow[] = [], bankDays: StatementDays[] | null = null): DocSet {
  const fyStart = workspace.fiscal_year_start_month ?? 4;
  const g3 = facts.gstr3b ?? [];
  const gst = g3.length ? buildGstMonthly(g3, fyStart) : null;
  const bridge = gst ? buildGstBridge(workspace, statements, gst.series) : null;
  const stockFacts = facts.stock_statement ?? [];
  const stock = stockFacts.length ? buildStockMonthly(stockFacts, workspace, statements, gst?.series ?? null, facilities) : null;
  const bankFacts = facts.bank_statement ?? [];
  const conduct = bankDays ? { statements: bankDays, facilities, dp: new Map((stock?.rows ?? []).map((r) => [r.month, r.dp_to_use])), bank_docs: new Set(bankFacts.map((f) => f.document_id)).size } : null;
  const bank = bankFacts.length ? buildBankMonthly(bankFacts, fyStart, gst ? new Map(gst.rows.map((r) => [r.month, r.sales_incl_tax])) : null, conduct) : null;
  const g1 = facts.gstr1 ?? [];
  const gstr1 = g1.length ? buildGstr1Monthly(g1, g3, fyStart) : null;
  const mis = facts.store_mis ?? [];
  const stores = mis.length ? buildStoreMis(mis, workspace, statements) : null;
  return { gst, bridge, stock, bank, gstr1, stores };
}

export async function loadDocSet(admin: SupabaseClient, workspace: Ws, statements: FinancialStatement[], facilities: FacilityRow[] = []): Promise<DocSet> {
  const [loaded, bankDays] = await Promise.all([Promise.all(DOC_TYPES.map((t) => loadDocFacts(admin, workspace.id, t))), loadBankDays(admin, workspace.id)]);
  const facts: DocFacts = Object.fromEntries(DOC_TYPES.map((t, i) => [t, loaded[i].facts]));
  return buildDocSet(facts, workspace, statements, facilities, bankDays);
}
