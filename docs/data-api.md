# Reading Sentinel's data from a program

One endpoint returns a company's reported figures, the ratios Sentinel worked out, and its findings, as rows. The same rows feed the Excel, CSV and SQL downloads, so a script, a Power BI model or an AI agent reads exactly what an analyst sees on screen.

```
POST /api/sentinel/export/data?format=json
Authorization: Bearer <the signed-in person's Supabase access token>
Content-Type: application/json

{ "workspace_id": "<the company's id>" }
```

`format` is `json`, `csv`, `sql` or `xlsx` (the default). For `csv`, add `&table=findings` to get findings instead of facts.

The caller must be able to read the company. A company that belongs to someone else, or does not exist, returns 404; no token returns 401. Nothing is returned for a company the caller cannot already see on screen.

## The JSON reply

```json
{
  "schema_version": 1,
  "company": "Alpha Tyres",
  "unit": "INR crore",
  "note": "A blank value (null) means ...",
  "columns": { "facts": ["company", "basis", "..."], "findings": ["company", "..."] },
  "facts":    [ { "company": "...", "basis": "consolidated", "period_label": "FY26", "period_end_date": "2026-03-31",
                  "period_type": "FY", "statement": "Income statement", "item_key": "revenue_from_operations",
                  "item": "Revenue from operations", "value": 1200, "unit": "INR crore", "kind": "reported", "note": "" } ],
  "findings": [ { "company": "...", "basis": "...", "period_label": "FY26", "source": "...", "reader": "...",
                  "severity": "medium", "title": "...", "detail": "...", "page": 112 } ]
}
```

- `kind` is `reported` for lines as filed, or `computed` for a ratio Sentinel worked out; for a computed row the `note` gives the formula.
- `value` is in the row's own `unit` (as reported, not the screen's Display unit). Shares are fractions: 0.15 is 15%.
- `null` means the filing did not give the figure, or the ratio could not be worked out (an input is missing or a denominator is not positive). It is never a zero.
- A finding is a reason to read the page it names, not a conclusion about the company. `page` and the printed words in `detail` say where to look. An empty `findings` list means nothing was found in what was read, which is not the same as clean: a note that was not read cannot raise a finding.
- `schema_version` changes only when a column is renamed or removed. New columns may be added without a bump, so read by name, not by position.

## Checking it

The Excel download carries a **Cross-check** sheet that recomputes ten ratios from the reported lines with Excel formulas of their own and sets the result beside Sentinel's value. Do the same in your own code before relying on a ratio: take the reported rows, compute it yourself, compare.
