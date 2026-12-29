// Who a company is compared with (lib/peers.ts): steel with steel when enough companies share the industry, the rest of the sector otherwise, and the whole
// sector when the rest is too small to compare with. Every company is in exactly one group, so flags are raised once.

import { test } from "node:test";
import assert from "node:assert/strict";
import { industryGroup, peerGroups, peersOf } from "../../app/sentinel/lib/peers";

const w = (id: string, sector: string, industry: string | null) => ({ id, sector, industry, company_name: id });
const all = [
  w("jsw", "manufacturing", "Steel"), w("tata", "manufacturing", "Steel"), w("bhushan", "manufacturing", "Steel"), w("monnet", "manufacturing", "Steel"),
  w("alok", "manufacturing", "Textiles"), w("sintex", "manufacturing", "Textiles"), w("videocon", "manufacturing", "Consumer electronics and oil and gas"), w("suzlon", "manufacturing", "Wind turbines"),
  w("cigniti", "technology", "IT services"), w("nucleus", "technology", "Banking software"), w("sasken", "technology", "Engineering services"), w("brightcom", "technology", "Digital advertising"),
];
const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();

test("peers: a steel maker is compared with steel makers, not with televisions and wind turbines", () => {
  const p = peersOf(all[0], all);
  assert.deepEqual(ids(p.peers), ["bhushan", "jsw", "monnet", "tata"]);
  assert.equal(p.label, "Steel");
  assert.equal(p.byIndustry, true);
});

test("peers: an industry too small for its own group is compared with the rest of its sector", () => {
  const p = peersOf(all[4], all);
  assert.deepEqual(ids(p.peers), ["alok", "sintex", "suzlon", "videocon"]);
  assert.equal(p.label, "the rest of its sector");
});

test("peers: when the rest of the sector is too small, the whole sector is used", () => {
  const p = peersOf(all[11], all);
  assert.deepEqual(ids(p.peers), ["brightcom", "cigniti", "nucleus", "sasken"]);
  assert.equal(p.label, "its whole sector");
});

test("peers: the groups are a partition, so each company's flags are raised once", () => {
  const groups = [...peerGroups(all).values()];
  const flat = groups.flatMap((g) => g.map((x) => x.id));
  assert.equal(flat.length, all.length);
  assert.equal(new Set(flat).size, all.length);
});

test("peers: industries named in different words fall in the same group", () => {
  assert.equal(industryGroup("Steel"), industryGroup("Integrated iron and steel"));
  assert.equal(industryGroup("Roads"), industryGroup("Construction"));
  assert.equal(industryGroup("IT services"), industryGroup("Banking software"));
  assert.equal(industryGroup(null), null);
});
