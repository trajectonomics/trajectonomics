import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FAR_FUTURE_ART,
  FUTURE_ART,
  MONTH_ART,
  PAST_ART,
  RECENT_ART,
  headerArtFor,
} from "../../src/lib/headerArt.ts";

// `headerArtFor(periodStart, periodEnd, today, offset)` takes local YYYY-MM-DD dates,
// a period whose start and end are both included, and the page's period offset
// (0 = the current period, negative = past, positive = future).

test("the current period shows last week's art while today is inside its window", () => {
  const art = headerArtFor("2026-11-28", "2026-12-27", "2026-12-01", 0);
  assert.equal(art, RECENT_ART.art);
  assert.equal(art?.src, "/header-art/recent.webp");
});

test("the current period draws the robot after last week's window", () => {
  assert.equal(headerArtFor("2026-11-28", "2026-12-27", "2026-12-08", 0), null);
});

test("a past calendar month shows that month's art", () => {
  assert.equal(headerArtFor("2026-10-01", "2026-10-31", "2026-12-01", -1), MONTH_ART["2026-10"]);
  assert.equal(headerArtFor("2026-11-01", "2026-11-30", "2026-12-01", -2), MONTH_ART["2026-11"]);
});

test("a past period starting on the 28th shows the next month's art", () => {
  assert.equal(headerArtFor("2026-09-28", "2026-10-27", "2026-12-01", -2), MONTH_ART["2026-10"]);
  assert.equal(headerArtFor("2026-10-28", "2026-11-27", "2026-12-01", -1), MONTH_ART["2026-11"]);
});

test("a past period with no month art shows the past picture", () => {
  assert.equal(headerArtFor("2026-08-01", "2026-08-31", "2026-12-01", -4), PAST_ART);
  assert.equal(PAST_ART.src, "/header-art/past.webp");
  assert.equal(PAST_ART.label, undefined);
});

test("the next three months each show their own picture and label", () => {
  const expected = [
    ["/header-art/next-1.webp", "Next month", "เดือนหน้า"],
    ["/header-art/next-2.webp", "In 2 months", "อีก 2 เดือน"],
    ["/header-art/next-3.webp", "In 3 months", "อีก 3 เดือน"],
  ];
  for (const [index, [src, en, th]] of expected.entries()) {
    const art = headerArtFor("2027-01-01", "2027-01-31", "2026-12-01", index + 1);
    assert.equal(art, FUTURE_ART[index]);
    assert.equal(art?.src, src);
    assert.deepEqual(art?.label, { en, th });
  }
});

test("further ahead shows the far-future picture and label", () => {
  assert.equal(headerArtFor("2027-04-01", "2027-04-30", "2026-12-01", 4), FAR_FUTURE_ART);
  assert.equal(headerArtFor("2027-12-01", "2027-12-31", "2026-12-01", 12), FAR_FUTURE_ART);
  assert.equal(FAR_FUTURE_ART.src, "/header-art/far.webp");
  assert.deepEqual(FAR_FUTURE_ART.label, { en: "Further ahead", th: "อีกนานเลย" });
});
