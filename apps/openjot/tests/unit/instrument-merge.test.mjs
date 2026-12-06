import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCatalogue, mergeCatalogue, normalizeQuery, searchInstruments } from "../../src/lib/instrumentSearch.ts";

const bundled = [
  { symbol: "BTC", assetClass: "crypto", nameEn: "Bitcoin" },
  { symbol: "PTT", assetClass: "stock", market: "th", nameEn: "PTT" },
];

test("feed instruments not in the bundled catalogue are appended", () => {
  const merged = mergeCatalogue(bundled, [
    { symbol: "ETH", assetClass: "crypto", nameEn: "Ethereum", nameTh: "อีเธอเรียม" },
    { symbol: "AAPL", assetClass: "stock", market: "us", nameEn: "Apple" },
  ]);
  assert.deepEqual(
    merged.map((instrument) => instrument.symbol),
    ["BTC", "PTT", "ETH", "AAPL"],
  );
  assert.equal(merged[2].assetClass, "crypto");
  assert.equal(merged[3].market, "us");
});

test("a bundled instrument wins over the feed, ignoring the symbol's case", () => {
  const merged = mergeCatalogue(bundled, [
    { symbol: "btc", assetClass: "crypto", nameEn: "Bitcoin from the feed" },
    { symbol: "ptt", assetClass: "stock", market: "th", nameEn: "PTT feed" },
  ]);
  assert.deepEqual(merged, bundled);
});

test("the same symbol in another market or asset class is a different instrument", () => {
  const merged = mergeCatalogue(bundled, [
    { symbol: "PTT", assetClass: "stock", market: "us", nameEn: "PTT ADR" },
    { symbol: "BTC", assetClass: "fund", nameEn: "A fund named BTC" },
  ]);
  assert.equal(merged.length, 4);
});

test("unknown asset classes, missing symbols and repeats inside the feed are dropped", () => {
  const merged = mergeCatalogue(bundled, [
    { symbol: "  ", assetClass: "crypto", nameEn: "Nameless" },
    { symbol: "DOGE", assetClass: "nft", nameEn: "Not an asset class" },
    { symbol: "ETH", assetClass: "crypto", nameEn: "Ethereum" },
    { symbol: "eth", assetClass: "crypto", nameEn: "Ethereum again" },
  ]);
  assert.deepEqual(
    merged.map((instrument) => instrument.symbol),
    ["BTC", "PTT", "ETH"],
  );
});

test("an empty feed leaves the bundled catalogue as it was", () => {
  assert.deepEqual(mergeCatalogue(bundled, []), bundled);
});

test("a merged feed instrument is searchable", () => {
  const merged = mergeCatalogue(bundled, [
    { symbol: "SOL", assetClass: "crypto", nameEn: "Solana" },
  ]);
  assert.deepEqual(
    searchInstruments("sol", { own: [], catalogue: merged }).map((row) => row.symbol),
    ["SOL"],
  );
});
