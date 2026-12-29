// Back-test v2 population from IBBI's lists (lib/evaluation/population.ts): mechanical, listed companies only, a fixed sample, reports dated before the event.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPopulation, readIbbiList, reportsBefore } from "../../app/sentinel/lib/evaluation/population";

const TEXT = [
  "Sl. No. CIN Corporate Debtor Commencement Date",
  "1 U60231AP1995PLC020693 Synergies-Dooray Automotive Limited FC No 23-01-2017 02-08-2017",
  "2 L27100MH1987PLC044153 Example Steel",
  "Limited FC No 14-06-2019 11-03-2021",
  "3 L45200DL1996PLC080311 Example Infra Projects Ltd OC Yes 02-02-2022 15-06-2023",
  "4 L99999GJ2001PLC039999 Late Co Ltd FC No 10-10-2024 01-01-2026",
].join("\n");

test("rows are read from an IBBI list, a name split over two lines included", () => {
  const rows = readIbbiList(TEXT, "resolution");
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[1], { company: "Example Steel Limited", cin: "L27100MH1987PLC044153", commenced: "2019-06-14", list: "resolution" });
});

test("only listed companies inside the window are taken, less those already read", () => {
  const rows = readIbbiList(TEXT, "resolution");
  const p = buildPopulation(rows, { from: "2019-04-01", to: "2024-03-31", exclude: ["Example Infra Projects Limited"], size: 10 });
  assert.equal(p.eligible, 1);
  assert.equal(p.chosen[0].company, "Example Steel Limited");
});

test("the reports to fetch are the last two whose report was out before the process began", () => {
  assert.deepEqual(reportsBefore("2019-06-14").map((r) => r.label), ["FY2017-18", "FY2016-17"]);
  assert.deepEqual(reportsBefore("2022-11-02").map((r) => r.label), ["FY2021-22", "FY2020-21"]);
});
