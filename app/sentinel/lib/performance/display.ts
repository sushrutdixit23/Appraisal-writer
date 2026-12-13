// Sentinel - performance figures are worked in crore so companies and documents can be compared. This turns them back into the
// unit the page or file labels them in: the display unit if one is picked, otherwise the company's own reporting unit, which is
// what DisplayFormat.ownLabel names. (DisplayFormat.fromCrore alone would leave crore under a lakh label when nothing is picked.)

import type { DisplayFormat } from "../displayUnitCore";
import { croreFactor } from "../units";

export function ownFromCrore(du: Pick<DisplayFormat, "fromCompany">, companyUnit: string | null | undefined): (crore: number) => number {
  const factor = croreFactor(companyUnit);
  return (v) => du.fromCompany(factor ? v / factor : v, companyUnit);
}
