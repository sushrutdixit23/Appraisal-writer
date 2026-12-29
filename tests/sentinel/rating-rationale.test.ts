// Rating rationales (lib/ratingRationale.ts): which way each rating moved, a D rating, an issuer not cooperating, liquidity, and the filing that comes of it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { compareRatings, rationaleFiling, readRationale } from "../../app/sentinel/lib/ratingRationale";

test("CRISIL's own layout (Vodafone Idea, 24 January 2020): a downgrade from BBB- to BB on negative watch, liquidity stretched", () => {
  const text = [
    "Rating Rationale", "January 24, 2020 | Mumbai", "Vodafone Idea Limited",
    "Rating downgraded to 'CRISIL BB'; continues on 'Rating Watch with Negative Implications'",
    "Rs.3500 Crore Non Convertible Debentures CRISIL BB (Downgraded from 'CRISIL BBB-'; Continues on 'Rating Watch with Negative Implications')",
    "Liquidity Stretched", "The company's cash and equivalents ...",
  ].join("\n");
  const r = readRationale(text);
  assert.equal(r.agency, "CRISIL");
  assert.equal(r.date, "2020-01-24");
  assert.ok(r.moves.some((m) => m.rating === "BB" && m.previous === "BBB-" && m.direction === "down"));
  assert.equal(r.watch_negative, true);
  assert.equal(r.liquidity, "stretched");
  assert.equal(r.default_rating, false);
  const f = rationaleFiling(r, "vil.pdf")!;
  assert.equal(f.kind, "rating_downgrade");
  assert.match(f.headline, /CRISIL rationale of 2020-01-24: downgraded BBB- to BB; on watch with negative implications; liquidity stretched/);
});

test("ICRA and CARE wording; a D rating is a default, and an issuer not cooperating is said in words", () => {
  const icra = readRationale("March 5, 2024\nICRA Limited\nLong-term fund-based limits [ICRA]D; ISSUER NOT COOPERATING; downgraded from [ICRA]BB+(Stable)");
  assert.equal(icra.agency, "ICRA");
  assert.equal(icra.default_rating, true);
  assert.equal(icra.not_cooperating, true);
  assert.equal(rationaleFiling(icra, "x.pdf")!.kind, "default");
  const care = readRationale("CARE Ratings Limited\nAugust 1, 2023\nLong Term Bank Facilities CARE BB+; Stable (Double B Plus; Outlook: Stable) Revised from CARE BBB-; Negative");
  assert.ok(care.moves.some((m) => m.rating === "BB+" && m.previous === "BBB-" && m.direction === "down"));
});

test("a reaffirmation or an upgrade raises no filing; a short-term A1 is not read as an A", () => {
  const up = readRationale("India Ratings and Research\n12 June 2024\nIND A+/Stable; Upgraded from IND A/Positive\nShort-term IND A1 Affirmed\nLiquidity Indicator - Adequate");
  assert.ok(up.moves.some((m) => m.rating === "A+" && m.direction === "up"));
  assert.ok(up.moves.some((m) => m.rating === "A1"));
  assert.equal(up.liquidity, "adequate");
  assert.equal(rationaleFiling(up, "up.pdf"), null);
  assert.equal(compareRatings("BBB", "A-"), "down");
  assert.equal(compareRatings("A1", "BBB"), "unknown");
});
