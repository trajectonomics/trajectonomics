// Run with: bun test (or node --test site/prices.test.js)
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCryptoFile,
  CRYPTO_PATH,
  CRYPTO_URL,
  handlePrices,
  LAST_GOOD_URL,
  priceString,
  TICKER_URL,
} from "./prices.js";
import { handle } from "./release.js";

const NOW = new Date("2026-12-06T14:05:09.123Z");
const STAMP = "2026-12-06T21:05:09+07:00";
const FETCHED = [
  { symbol: "BTC_THB", last: "1590281.10" },
  { symbol: "ETH_THB", last: "90000.50" },
];
const FILE = buildCryptoFile(FETCHED, NOW);

/** Every way Bitkub can fail: refused, unusable body, non-2xx, and a ticker with no usable row. */
const FAILURES = [
  { refuse: true },
  { body: "<html>not json</html>" },
  { status: 500, body: "no" },
  { body: "[]" },
];

function request(path = CRYPTO_PATH, init = {}) {
  return new Request(`https://trajectonomics.com${path}`, init);
}

/** An in-memory Cache API stand-in: `match` by request URL, `put` as text. */
function memoryCache(initial = {}) {
  const store = new Map(Object.entries(initial));
  const puts = [];
  return {
    store,
    puts,
    async match(req) {
      const body = store.get(req.url);
      return body === undefined ? undefined : new Response(body);
    },
    async put(req, res) {
      puts.push(req.url);
      store.set(req.url, await res.text());
    },
  };
}

/** A ctx that collects waitUntil promises so a test can wait for the cache writes. */
function context() {
  const pending = [];
  return {
    waitUntil: (promise) => pending.push(promise),
    settle: () => Promise.all(pending),
  };
}

/** A fake Bitkub: an optional status, an optional raw body, or a network failure. */
function upstream({ status = 200, body = JSON.stringify(FETCHED), refuse = false } = {}) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (refuse) throw new TypeError("network down");
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  return { fetch, calls };
}

test("a price keeps at most 8 fraction digits, cut and never rounded", () => {
  assert.equal(priceString("1590281.10"), "1590281.1");
  assert.equal(priceString("0.000000123456"), "0.00000012");
  assert.equal(priceString("1.234567899"), "1.23456789");
  assert.equal(priceString("100.00000000"), "100");
  assert.equal(priceString("0.100000000"), "0.1");
  assert.equal(priceString("1590281"), "1590281");
});

test("a price outside the grammar, or one that truncates to zero, is dropped", () => {
  for (const raw of [
    "0",
    "0.000000001",
    "0.00000000",
    "00.00000000",
    "1.",
    ".5",
    "1e3",
    "-1",
    "+1",
    "1.2.3",
    " 1",
    "1 ",
    "",
    null,
    undefined,
    1,
    1.5,
  ]) {
    assert.equal(priceString(raw), null, String(raw));
  }
});

test("only THB rows with a crypto symbol and a usable price become instruments", () => {
  const file = buildCryptoFile(
    [
      { symbol: "BTC_THB", last: "1" },
      { symbol: "ada_THB", last: "30" },
      { symbol: "ABCDEFGHIJKLMNO_THB", last: "2" },
      { symbol: "ABCDEFGHIJKLMNOP_THB", last: "1" },
      { symbol: "bad coin_THB", last: "1" },
      { symbol: "BT-C_THB", last: "1" },
      { symbol: "BTC_USDT", last: "48000" },
      { symbol: "LOW_THB", last: "0" },
      { symbol: "TINY_THB", last: "0.000000001" },
      { symbol: "SCI_THB", last: "1e3" },
      { symbol: "NEG_THB", last: "-1" },
      { symbol: 7, last: "1" },
      null,
    ],
    NOW,
  );
  assert.deepEqual(
    file.instruments.map((instrument) => instrument.symbol),
    ["ABCDEFGHIJKLMNO", "ADA", "BTC"],
  );
});

test("the common coins get their names, and every other symbol is its own name", () => {
  const file = buildCryptoFile(
    [
      { symbol: "BTC_THB", last: "1590281.10" },
      { symbol: "ETH_THB", last: "90000.50" },
      { symbol: "USDT_THB", last: "32.50" },
      { symbol: "XRP_THB", last: "45" },
      { symbol: "BNB_THB", last: "20000" },
      { symbol: "SOL_THB", last: "5000" },
      { symbol: "DOGE_THB", last: "5.5" },
      { symbol: "ADA_THB", last: "30" },
      { symbol: "KUB_THB", last: "12.5" },
      { symbol: "USDC_THB", last: "32.4" },
      { symbol: "PEPE_THB", last: "0.0001" },
    ],
    NOW,
  );
  const bySymbol = Object.fromEntries(file.instruments.map((i) => [i.symbol, i]));
  assert.deepEqual(bySymbol.BTC, {
    symbol: "BTC",
    nameEn: "Bitcoin",
    nameTh: "บิตคอยน์",
    priceThb: "1590281.1",
    priceAsOf: STAMP,
  });
  assert.equal(bySymbol.ETH.nameEn, "Ethereum");
  assert.equal(bySymbol.ETH.nameTh, "อีเธอเรียม");
  assert.equal(bySymbol.USDT.nameTh, "เทเธอร์");
  assert.equal(bySymbol.XRP.nameEn, "XRP");
  assert.equal(bySymbol.BNB.nameTh, "BNB");
  assert.equal(bySymbol.SOL.nameTh, "โซลานา");
  assert.equal(bySymbol.DOGE.nameTh, "โดชคอยน์");
  assert.equal(bySymbol.ADA.nameTh, "คาร์ดาโน");
  assert.equal(bySymbol.KUB.nameEn, "Bitkub Coin");
  assert.equal(bySymbol.KUB.nameTh, "บิทคับคอยน์");
  assert.equal(bySymbol.USDC.nameEn, "USD Coin");
  assert.deepEqual(bySymbol.PEPE, {
    symbol: "PEPE",
    nameEn: "PEPE",
    nameTh: "PEPE",
    priceThb: "0.0001",
    priceAsOf: STAMP,
  });
  // Crypto has no market: the ADR's `market` is a stock field.
  assert.equal("market" in bySymbol.BTC, false);
});

test("the file is the ADR's schema, built from the ticker's newest price", () => {
  assert.equal(FILE.schema, 1);
  assert.equal(FILE.assetClass, "crypto");
  assert.equal(FILE.builtAt, STAMP);
  assert.deepEqual(
    FILE.instruments.map((i) => [i.symbol, i.priceThb, i.priceAsOf]),
    [
      ["BTC", "1590281.1", STAMP],
      ["ETH", "90000.5", STAMP],
    ],
  );
});

test("the stamps are Bangkok time with +07:00, no milliseconds, whatever the host zone", () => {
  const midnight = new Date("2026-12-06T20:30:00Z");
  assert.equal(buildCryptoFile(FETCHED, midnight).builtAt, "2026-12-07T03:30:00+07:00");
  assert.equal(buildCryptoFile(FETCHED, Date.parse("2026-12-06T14:05:09.123Z")).builtAt, STAMP);
  assert.equal(buildCryptoFile(FETCHED, NOW).instruments[0].priceAsOf, STAMP);
});

test("instruments are sorted by symbol", () => {
  const file = buildCryptoFile(
    [
      { symbol: "ZEC_THB", last: "1" },
      { symbol: "ADA_THB", last: "1" },
      { symbol: "BTC_THB", last: "1" },
    ],
    NOW,
  );
  assert.deepEqual(
    file.instruments.map((i) => i.symbol),
    ["ADA", "BTC", "ZEC"],
  );
});

test("a ticker with nothing usable throws", () => {
  assert.throws(() => buildCryptoFile([], NOW));
  assert.throws(() => buildCryptoFile([{ symbol: "BTC_USDT", last: "48000" }], NOW));
  assert.throws(() => buildCryptoFile(null, NOW));
});

test("only GET and HEAD are answered, with Allow: GET, HEAD", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const bitkub = upstream();
    const res = await handlePrices(request(CRYPTO_PATH, { method }), null, {
      fetch: bitkub.fetch,
      cache: memoryCache(),
    });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.get("allow"), "GET, HEAD", method);
    assert.deepEqual(bitkub.calls, [], method);
  }
});

test("every path but v1/crypto.json is a plain 404", async () => {
  for (const path of [
    "/openjot/prices/v1/stock.json",
    "/openjot/prices/v1/fund.json",
    "/openjot/prices/v1/gold.json",
    "/openjot/prices/v1/crypto",
    "/openjot/prices/v1/crypto.json.txt",
    "/openjot/prices/v2/crypto.json",
    "/openjot/prices/",
  ]) {
    const bitkub = upstream();
    const res = await handlePrices(request(path), null, {
      fetch: bitkub.fetch,
      cache: memoryCache(),
    });
    assert.equal(res.status, 404, path);
    assert.equal(await res.text(), "not found", path);
    assert.deepEqual(bitkub.calls, [], path);
  }
});

test("a cached file is served without asking Bitkub", async () => {
  const cache = memoryCache({ [CRYPTO_URL]: JSON.stringify(FILE) });
  const bitkub = upstream();
  const res = await handlePrices(request(), null, { fetch: bitkub.fetch, cache });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "public, max-age=900");
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("x-price-feed"), null);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.deepEqual(await res.json(), FILE);
  assert.deepEqual(bitkub.calls, []);
  assert.deepEqual(cache.puts, []);
});

test("a miss reads the ticker once and stores a fresh and a last-good copy", async () => {
  const cache = memoryCache();
  const bitkub = upstream();
  const ctx = context();
  const res = await handlePrices(request(), ctx, {
    fetch: bitkub.fetch,
    cache,
    now: () => NOW,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), FILE);
  await ctx.settle();
  assert.deepEqual(bitkub.calls, [TICKER_URL]);
  assert.deepEqual(cache.puts, [CRYPTO_URL, LAST_GOOD_URL]);
  assert.equal(cache.store.get(CRYPTO_URL), JSON.stringify(FILE));
  assert.equal(cache.store.get(LAST_GOOD_URL), JSON.stringify(FILE));
});

test("a query string changes neither the file nor the cache key", async () => {
  const cache = memoryCache({ [CRYPTO_URL]: JSON.stringify(FILE) });
  const bitkub = upstream();
  const hit = await handlePrices(request(`${CRYPTO_PATH}?v=2&lang=th`), null, {
    fetch: bitkub.fetch,
    cache,
  });
  assert.deepEqual(await hit.json(), FILE);
  assert.deepEqual(bitkub.calls, []);

  const empty = memoryCache();
  const ctx = context();
  const miss = await handlePrices(request(`${CRYPTO_PATH}?v=2`), ctx, {
    fetch: bitkub.fetch,
    cache: empty,
    now: () => NOW,
  });
  assert.equal(miss.status, 200);
  await ctx.settle();
  assert.deepEqual(empty.puts, [CRYPTO_URL, LAST_GOOD_URL]);
});

test("a Bitkub failure serves the last good copy as stale", async () => {
  for (const options of FAILURES) {
    const cache = memoryCache({ [LAST_GOOD_URL]: JSON.stringify(FILE) });
    const bitkub = upstream(options);
    const ctx = context();
    const res = await handlePrices(request(), ctx, {
      fetch: bitkub.fetch,
      cache,
      now: () => NOW,
    });
    assert.equal(res.status, 200, JSON.stringify(options));
    assert.equal(res.headers.get("x-price-feed"), "stale");
    assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
    assert.equal(res.headers.get("cache-control"), "public, max-age=900");
    assert.deepEqual(await res.json(), FILE);
    await ctx.settle();
    assert.deepEqual(cache.puts, []);
  }
});

test("a Bitkub failure with no last good copy is a 503 that waits 15 minutes", async () => {
  for (const options of FAILURES) {
    const cache = memoryCache();
    const bitkub = upstream(options);
    const res = await handlePrices(request(), null, { fetch: bitkub.fetch, cache });
    assert.equal(res.status, 503, JSON.stringify(options));
    assert.equal(res.headers.get("retry-after"), "900");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-price-feed"), null);
    assert.equal(await res.text(), "price feed unavailable");
    assert.deepEqual(bitkub.calls, [TICKER_URL]);
  }
});

test("HEAD answers the same headers and no body", async () => {
  const cache = memoryCache({ [CRYPTO_URL]: JSON.stringify(FILE) });
  const res = await handlePrices(request(CRYPTO_PATH, { method: "HEAD" }), null, {
    fetch: upstream().fetch,
    cache,
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(res.body, null);
});

test("release.js routes the price feed and leaves other paths to the Site", async () => {
  let assets = 0;
  const env = {
    ASSETS: {
      fetch: async () => {
        assets += 1;
        return new Response("asset");
      },
    },
  };
  const res = await handle(request(), env, null, {
    fetch: upstream().fetch,
    cache: memoryCache(),
    now: () => NOW,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), FILE);

  const missing = await handle(request("/openjot/prices/v1/stock.json"), env, null, {
    fetch: upstream().fetch,
    cache: memoryCache(),
  });
  assert.equal(missing.status, 404);
  assert.equal(assets, 0);

  const asset = await handle(new Request("https://trajectonomics.com/blog/"), env, null, {});
  assert.equal(await asset.text(), "asset");
  assert.equal(assets, 1);
});
