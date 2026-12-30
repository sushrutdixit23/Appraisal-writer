// Sentinel - performance thresholds. Starting assumptions, fixed before any real borrower file was read
// (docs/performance/THRESHOLDS.md). Every finding that uses one says so.

export const STARTING_ASSUMPTION = "starting assumption";

export const PERF_THRESHOLDS = {
  fixedChargeCover: { medium: 1.5, high: 1.1 },
  rentPctSales: { medium: 0.12, high: 0.18 },
  inventoryDaysRise: { medium: 0.2, high: 0.4 },
  quarterSumToleranceCrore: 1,
  gstGap: { medium: 0.1, high: 0.25 },
  missingMonths: { medium: 1, high: 3 },
  lateFeeMonths: { medium: 1, high: 3 },
  stockVsAudited: { medium: 0.1, high: 0.25 },
  stockSalesVsGst: { medium: 0.1, high: 0.25 },
  routing: { medium: 0.7, high: 0.5, months: 3 },
  cashWithdrawal: { medium: 0.1, high: 0.25 },
  gstr1Vs3b: { medium: 0.02, high: 0.1 },
  buyerTop10: { medium: 0.5, high: 0.75 },
  // Lower is worse: the share of last year's B2B sales that came from buyers who bought again this year.
  buyerRetention: { medium: 0.8, high: 0.6 },
  // One buyer that stopped buying and was this large a share of last year's B2B sales is named on its own.
  lostBuyerShare: 0.05,
  creditNotes: { medium: 0.05, high: 0.1 },
  gstr1Amend: { medium: 0.05, high: 0.15 },
  gstr1AmendAgeMonths: 6,
  sssg: { medium: 0, high: -0.05 },
  misVsAudited: { medium: 0.05, high: 0.15 },
} as const;
