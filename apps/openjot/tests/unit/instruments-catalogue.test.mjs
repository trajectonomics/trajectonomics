import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Guards static/instruments/v1.json (scripts/instruments.mjs): the offline starter catalogue the
// add-holding forms search. It mirrors ADR 0014's price-feed shape, so the platform feed can
// replace or extend it.
const catalogue = JSON.parse(
  readFileSync(new URL("../../static/instruments/v1.json", import.meta.url), "utf8"),
);
const instruments = catalogue.instruments;
const ASSET_CLASSES = new Set(["fund", "stock", "crypto", "gold"]);

test("the catalogue is schema 1 and names its two sources", () => {
  assert.equal(catalogue.schema, 1);
  assert.ok(!Number.isNaN(Date.parse(catalogue.builtAt)), "builtAt is not an ISO date");
  assert.deepEqual(
    catalogue.sources.map((source) => source.id),
    ["th-sec-funds", "sec-edgar"],
  );
  for (const source of catalogue.sources) {
    assert.equal(typeof source.attribution, "string");
    assert.ok(source.attribution.length > 0);
    assert.match(source.url, /^https:\/\//);
  }
});

test("every entry has an upper-case, unique symbol and a valid asset class", () => {
  assert.ok(Array.isArray(instruments) && instruments.length > 1_000);
  const seen = new Set();
  for (const instrument of instruments) {
    assert.equal(typeof instrument.symbol, "string");
    assert.ok(instrument.symbol.length > 0, "an instrument has no symbol");
    assert.equal(instrument.symbol, instrument.symbol.toUpperCase());
    assert.ok(!seen.has(instrument.symbol), `duplicate symbol ${instrument.symbol}`);
    seen.add(instrument.symbol);
    assert.ok(ASSET_CLASSES.has(instrument.assetClass), `${instrument.symbol} has no assetClass`);
    assert.ok(
      typeof instrument.nameEn === "string" || typeof instrument.nameTh === "string",
      `${instrument.symbol} has no name`,
    );
  }
});

test("US stocks carry market us and an English name", () => {
  const us = instruments.filter((instrument) => instrument.assetClass === "stock");
  assert.ok(us.length > 0);
  for (const instrument of us) {
    assert.equal(instrument.market, "us", `${instrument.symbol} is not marked us`);
    assert.equal(typeof instrument.nameEn, "string", `${instrument.symbol} has no nameEn`);
  }
});

test("there are at least 1,000 Thai funds with a Thai name", () => {
  const funds = instruments.filter(
    (instrument) => instrument.assetClass === "fund" && typeof instrument.nameTh === "string",
  );
  assert.ok(funds.length >= 1_000, `only ${funds.length} funds have a Thai name`);
});

test("the two gold instruments ADR 0014 defines are present", () => {
  const gold = instruments.filter((instrument) => instrument.assetClass === "gold");
  assert.deepEqual(
    gold.map((instrument) => instrument.symbol),
    ["GOLD965", "GOLD9999G"],
  );
});

test("the catalogue is sorted by asset class then symbol", () => {
  for (let index = 1; index < instruments.length; index += 1) {
    const before = instruments[index - 1];
    const after = instruments[index];
    assert.ok(
      before.assetClass < after.assetClass ||
        (before.assetClass === after.assetClass && before.symbol < after.symbol),
      `${before.symbol} is out of order before ${after.symbol}`,
    );
  }
});
