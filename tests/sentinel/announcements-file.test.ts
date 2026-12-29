// Exchange announcements loaded from a file (lib/announcementsFile.ts): the same wording rules as the live feed, one filing per risk event.

import { test } from "node:test";
import assert from "node:assert/strict";
import { announcementDate, readAnnouncementsCsv } from "../../app/sentinel/lib/announcementsFile";

test("a BSE-style export: defaults and an auditor resigning become filings, routine rows are counted and left", () => {
  const csv = [
    "Subject,Category,Broadcast Date/Time",
    '"Disclosure of defaults on payment of interest/ repayment of principal amount on loans from banks / financial institutions",Company Update,29-12-2026 18:30:00',
    '"Resignation of Statutory Auditors",Company Update,02-11-2026 10:05:00',
    '"Outcome of Board Meeting - Financial Results for the quarter ended September 2026",Result,14-11-2026 16:00:00',
  ].join("\n");
  const r = readAnnouncementsCsv(csv);
  assert.equal(r.rows, 3);
  assert.deepEqual(r.filings.map((f) => f.kind), ["default", "auditor_resigned"]);
  assert.equal(r.filings[0].filed_at, "2026-12-29T18:30:00");
  assert.equal(readAnnouncementsCsv(csv).filings[0].external_id, r.filings[0].external_id); // the same file twice gives the same ids, so nothing is stored twice
});

test("dates as the exchanges print them, and a file without the columns says so", () => {
  assert.equal(announcementDate("29-Dec-2026 18:30"), "2026-12-29T18:30:00");
  assert.equal(announcementDate("2026-12-29"), "2026-12-29T00:00:00");
  assert.equal(announcementDate("5/1/2027"), "2027-01-05T00:00:00");
  assert.match(readAnnouncementsCsv("a,b\n1,2").error ?? "", /No subject or headline column/);
});
