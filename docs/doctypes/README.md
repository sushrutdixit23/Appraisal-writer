# Adding a report type

Every report type Sentinel reads (annual report, GSTR-3B, stock statement, bank statement and so on) is one
reader that meets the contract in `app/sentinel/lib/docs/types.ts`. Adding a type never changes another type.

1. Write its rules first, in `docs/doctypes/<id>.md`: what the document is, who issues it, which parts are read,
   which are not, and every check it runs with its threshold from `docs/performance/THRESHOLDS.md`.
2. Add the reader in `app/sentinel/lib/docs/<id>.ts` and synthetic fixtures under
   `tests/sentinel/fixtures/<id>/`. A reader is pure: bytes or page text in, facts and findings out. It calls no
   network and no model.
3. Register it in `app/sentinel/lib/docs/registry.ts`.
4. Add its cross-checks (comparisons with other documents on file) to the reader's `checks` list.
5. Add its export map, so its facts land in the Excel workbook and the Power BI star schema.

Its tests must show all four states: clean, finding, not read and not applicable.

A document's path through Sentinel: upload, sniff (every registered type scores the file, the highest wins and a
tie asks the person), read, preview, a person confirms, save as a document with its facts, cross-checks across
every document on file, findings on the Overview and the Performance page, then exports. Nothing is saved
without the confirm step.
