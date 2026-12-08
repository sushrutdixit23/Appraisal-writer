# Checking the PDF reading against the company's own XBRL

The statement figures Sentinel reads from an annual-report PDF were measured on two reports the fixes were built on. This check gives independent evidence on any company that publishes XBRL: the XBRL file is machine-readable, so it does not share the PDF reader's mistakes.

```powershell
npm run xbrl:check -- path\to\company.xml path\to\annual-report.pdf
npm run xbrl:check -- company.xml report.pdf --basis consolidated
```

It reads both files with Sentinel's own rules readers (no model, no network), matches periods by end date, converts both to crore, and compares every line that both files have. A line passes if it is within 0.5% or within 0.01 crore (rounding to the printed unit). It prints the differing lines first, then the agreeing ones, and exits 1 if anything differs.

## Getting the files

Download them yourself from the exchanges' own pages (one company at a time, no scraping):

- BSE: the [XBRL filings page](https://bseindia.com/corporates/xbrldetails.aspx)
- NSE: the [annual reports and XBRL page](https://www.nseindia.com/companies-listing/corporate-filings-annual-reports-xbrl)

Use the XBRL file and the PDF for the **same company, same year, same basis** (standalone or consolidated). An XBRL file from a quarterly results filing will share no period end date with an annual report; the command says so instead of comparing.

## Reading the result

- **A line that differs** is a reason to open both documents at that line. It does not say which side is wrong. A restated prior year or a different basis can explain it.
- **A line only one file has** is counted and is not an error: a PDF has lines an XBRL file leaves untagged, and the reverse.
- **Agreement is evidence, not proof.** Two files that agree on 40 lines support the reading; they say nothing about lines neither file has.

## What has not been verified

- The XBRL reader has been tested on an instance built to the XBRL 2.1 standard, **not on a real NSE or BSE file** (`tests/sentinel/xbrl.test.ts` says so). Real files may use tags the reader does not know. If so, the first message is "None of the numeric facts matched" or a list of unrecognised tags: send me that list and I will add them. That is a finding about the reader, not about the company.
- This command has been tested on made-up data. It has not been run on a real pair of files.
