import { test } from "node:test";
import assert from "node:assert/strict";
import { MONTH_ART, RECENT_ART, headerArtFor } from "../../src/lib/headerArt.ts";

// `headerArtFor(periodStart, periodEnd, today)` takes local YYYY-MM-DD dates and a
// period whose start and end are both included.

test("a future period draws the robot", () => {
  assert.equal(headerArtFor("2027-01-01", "2027-01-31", "2026-12-01"), null);
});

test("the current period shows last week's art while today is inside its window", () => {
  const art = headerArtFor("2026-11-28", "2026-12-27", "2026-12-01");
  assert.equal(art, RECENT_ART.art);
  assert.equal(art?.src, "/header-art/recent.webp");
});

test("the current period draws the robot after last week's window", () => {
  assert.equal(headerArtFor("2026-11-28", "2026-12-27", "2026-12-08"), null);
});

test("a past calendar month shows that month's art", () => {
  assert.equal(headerArtFor("2026-10-01", "2026-10-31", "2026-12-01"), MONTH_ART["2026-10"]);
});

test("a past period starting on the 28th shows the next month's art", () => {
  assert.equal(headerArtFor("2026-09-28", "2026-10-27", "2026-12-01"), MONTH_ART["2026-10"]);
  assert.equal(headerArtFor("2026-10-28", "2026-11-27", "2026-12-01"), MONTH_ART["2026-11"]);
});

test("a past month with no art draws the robot", () => {
  assert.equal(headerArtFor("2026-08-01", "2026-08-31", "2026-12-01"), null);
});
