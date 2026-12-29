// Sentinel - who a company is compared with. A sector is too wide for a credit analyst: "manufacturing" put JSW Steel beside Videocon's televisions and Suzlon's
// wind turbines, and its closest peer was Videocon. So companies are compared within their industry (steel with steel) whenever at least MIN_GROUP companies of
// the same sector share it, and otherwise with the rest of their sector: the companies whose industry is not large enough for a group of its own.
// When the rest of the sector is too small to compare with (Brightcom is the only technology company outside IT services), the whole sector is used.
// peerGroups is a partition (each company in one group), so a caller that computes flags group by group raises each company's flags once; a group may be
// compared with a wider set, so the caller keeps only its members' flags.

import type { Workspace } from "./types";

export const MIN_GROUP = 3;

const GROUPS: [RegExp, string][] = [
  [/steel|iron|ispat|metals?\b/i, "Steel"],
  [/textile|yarn|apparel|garment/i, "Textiles"],
  [/solar/i, "Solar"],
  [/construction|roads?\b|highway|transmission|engineering and construction|infrastructure develop/i, "Construction and engineering"],
  [/it services|software|engineering services|technology services|digital transformation/i, "IT services and software"],
  [/housing finance|home loans?/i, "Housing finance"],
  [/vehicle finance|auto(?:mobile)? finance/i, "Vehicle finance"],
  [/consumer finance|personal loans?/i, "Consumer finance"],
  [/infrastructure finance/i, "Infrastructure finance"],
  [/pharma|drugs?\b|formulations/i, "Pharmaceuticals"],
  [/real estate/i, "Real estate"],
];

/** The industry a company is grouped under, from its industry as entered, or null when it names none. */
export function industryGroup(industry: string | null | undefined): string | null {
  const t = (industry ?? "").trim();
  if (!t) return null;
  for (const [re, name] of GROUPS) if (re.test(t)) return name;
  return t.replace(/^./, (c) => c.toUpperCase());
}

/** The peer group a company belongs to among `all`: "sector|industry" for an industry with at least MIN_GROUP companies in the sector, else "sector|". */
export function peerGroupKey(w: Pick<Workspace, "sector" | "industry">, all: Pick<Workspace, "sector" | "industry">[]): string {
  const g = industryGroup(w.industry);
  if (g == null) return `${w.sector}|`;
  const n = all.filter((x) => x.sector === w.sector && industryGroup(x.industry) === g).length;
  return n >= MIN_GROUP ? `${w.sector}|${g}` : `${w.sector}|`;
}

/** The companies `subject` is compared with (itself included), and the words that say who they are. */
export function peersOf<W extends Pick<Workspace, "id" | "sector" | "industry">>(subject: W, all: W[]): { peers: W[]; label: string; byIndustry: boolean } {
  const key = peerGroupKey(subject, all);
  const peers = all.filter((w) => w.sector === subject.sector && peerGroupKey(w, all) === key);
  const industry = key.split("|")[1];
  if (industry) return { peers, label: industry, byIndustry: true };
  const sector = all.filter((w) => w.sector === subject.sector);
  if (peers.length < MIN_GROUP || peers.length === sector.length) return { peers: sector, label: "its whole sector", byIndustry: false };
  return { peers, label: "the rest of its sector", byIndustry: false };
}

/** `all`, split into peer groups. Each company is in exactly one. */
export function peerGroups<W extends Pick<Workspace, "id" | "sector" | "industry">>(all: W[]): Map<string, W[]> {
  const out = new Map<string, W[]>();
  for (const w of all) {
    const k = peerGroupKey(w, all);
    out.set(k, [...(out.get(k) ?? []), w]);
  }
  return out;
}
