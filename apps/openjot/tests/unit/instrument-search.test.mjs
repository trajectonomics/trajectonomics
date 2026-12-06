import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadCatalogue,
  normalizeQuery,
  searchInstruments,
} from "../../src/lib/instrumentSearch.ts";

const catalogue = [
  { symbol: "XABC", assetClass: "stock", market: "us", nameEn: "XABC Corp" },
  { symbol: "ABC", assetClass: "stock", market: "us", nameEn: "ABC Corp" },
  { symbol: "ABCD", assetClass: "stock", market: "us", nameEn: "ABCD Corp" },
  { symbol: "X-ABC", assetClass: "stock", market: "us", nameEn: "X ABC Corp" },
  { symbol: "ZZZ", assetClass: "fund", nameEn: "ABC Growth Fund" },
];

test("the query trims, collapses spaces and upper-cases Latin letters", () => {
  assert.equal(normalizeQuery("  k-usa   a(a) "), "K-USA A(A)");
  assert.equal(normalizeQuery("กองทุน เปิดเค"), "กองทุน เปิดเค");
  assert.equal(normalizeQuery(""), "");
});

test("an empty query suggests nothing", () => {
  assert.deepEqual(searchInstruments("", { own: ["BTC"], catalogue }), []);
  assert.deepEqual(searchInstruments("   ", { own: ["BTC"], catalogue }), []);
});

test("own holdings rank first, then exact, prefix, separator, name word and contains", () => {
  const results = searchInstruments("ABC", {
    own: ["ABCX"],
    catalogue,
    limit: 10,
  });
  assert.deepEqual(
    results.map((row) => row.symbol),
    ["ABCX", "ABC", "ABCD", "X-ABC", "ZZZ", "XABC"],
  );
  assert.deepEqual(
    results.map((row) => row.own),
    [true, false, false, false, false, false],
  );
});

test("a symbol prefix that ends at a separator beats one that runs into another word", () => {
  const funds = [
    { symbol: "K-USARMF", assetClass: "fund", nameTh: "กองทุนเปิดเค ยูเอสเอ" },
    { symbol: "K-USA-SSF", assetClass: "fund", nameTh: "กองทุนเปิดเค ยูเอสเอ" },
    { symbol: "K-USA-A(D)", assetClass: "fund", nameTh: "กองทุนเปิดเค ยูเอสเอ" },
    { symbol: "K-USA-A(A)", assetClass: "fund", nameTh: "กองทุนเปิดเค ยูเอสเอ" },
  ];
  assert.deepEqual(
    searchInstruments("K-USA", { own: [], catalogue: funds }).map((row) => row.symbol),
    ["K-USA-A(A)", "K-USA-A(D)", "K-USA-SSF", "K-USARMF"],
  );
});

test("within one kind of prefix match, a shorter symbol comes first", () => {
  const funds = [
    { symbol: "ABCDEF", assetClass: "fund", nameTh: "กองทุนเปิด" },
    { symbol: "ABCD", assetClass: "fund", nameTh: "กองทุนเปิด" },
  ];
  assert.deepEqual(
    searchInstruments("ABC", { own: [], catalogue: funds }).map((row) => row.symbol),
    ["ABCD", "ABCDEF"],
  );
});

test("a Thai name matches by word prefix", () => {
  const results = searchInstruments("กองทุนเปิดเค", {
    own: [],
    catalogue: [{ symbol: "K-USA-A(A)", assetClass: "fund", nameTh: "กองทุนเปิดเค ยูเอสเอ หุ้นทุน" }],
  });
  assert.equal(results[0]?.symbol, "K-USA-A(A)");
});

test("an asset-class filter drops catalogue rows but keeps own holdings", () => {
  const rows = [
    { symbol: "BTC", assetClass: "crypto", nameEn: "Bitcoin" },
    { symbol: "AAPL", assetClass: "stock", market: "us", nameEn: "Apple Inc." },
    { symbol: "K-USA-A(A)", assetClass: "fund", nameTh: "กองทุนเปิดเค" },
  ];
  const results = searchInstruments("B", {
    own: ["BTCX"],
    catalogue: rows,
    assetClasses: ["crypto"],
  });
  assert.deepEqual(
    results.map((row) => row.symbol),
    ["BTCX", "BTC"],
  );
  assert.equal(results[0]?.own, true);
});

test("an own holding and its catalogue row are one row, and the own one wins", () => {
  const rows = [
    { symbol: "BTC", assetClass: "crypto", nameEn: "Bitcoin" },
    { symbol: "WBTC", assetClass: "crypto", nameEn: "Wrapped Bitcoin" },
  ];
  const results = searchInstruments("BTC", { own: ["btc"], catalogue: rows });
  assert.deepEqual(
    results.map((row) => [row.symbol, row.own]),
    [
      ["BTC", true],
      ["WBTC", false],
    ],
  );
});

test("BTC ranks above WBTC, and SCBS&P500 is found by scbs&p", () => {
  const rows = [
    { symbol: "WBTC", assetClass: "crypto", nameEn: "Wrapped Bitcoin" },
    { symbol: "BTC", assetClass: "crypto", nameEn: "Bitcoin" },
    { symbol: "SCBS&P500", assetClass: "fund", nameTh: "กองทุนเปิดไทยพาณิชย์หุ้นยูเอส" },
    { symbol: "SCBSET", assetClass: "fund", nameTh: "กองทุนเปิดไทยพาณิชย์ เซ็ท" },
  ];
  assert.equal(searchInstruments("btc", { own: [], catalogue: rows })[0]?.symbol, "BTC");
  assert.equal(searchInstruments("scbs&p", { own: [], catalogue: rows })[0]?.symbol, "SCBS&P500");
});

test("the default limit is six", () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({
    symbol: `ABC${index}`,
    assetClass: "stock",
    market: "us",
    nameEn: `Company ${index}`,
  }));
  assert.equal(searchInstruments("ABC", { own: [], catalogue: rows }).length, 6);
});

test("loadCatalogue answers [] when the fetch fails", async () => {
  let requested = "";
  const loaded = await loadCatalogue(async (url) => {
    requested = url;
    throw new Error("offline");
  });
  assert.deepEqual(loaded, []);
  assert.ok(requested.endsWith("instruments/v1.json"), `unexpected URL ${requested}`);
});
