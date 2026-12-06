// The investment price feed for OpenJot, served under
// https://trajectonomics.com/openjot/prices/v1/<assetClass>.json in the format of
// apps/openjot/docs/adr/0014-investments-are-holdings-valued-from-their-newest-price.md.
// Routed from handle() in release.js (which stays the router).
//
// Only crypto is served today: the Worker reads Bitkub's public THB ticker (no key, no
// account) and rewrites it as the ADR's file. The other classes have no source yet, so
// every path except v1/crypto.json is a plain 404. The app downloads whole files, never
// sends what a person holds, and a setting turns the fetch off, so this endpoint learns
// only that someone asked for a file: no cookie, no identifier, no request log.

/** The one file served today, and the key it is cached under whatever the query says. */
export const CRYPTO_PATH = "/openjot/prices/v1/crypto.json";
export const CRYPTO_URL = `https://trajectonomics.com${CRYPTO_PATH}`;
/** The copy the fallback serves when Bitkub cannot be read. */
export const LAST_GOOD_URL = `${CRYPTO_URL}?last-good`;
/** Bitkub's public market ticker: a JSON array of symbol/last rows, prices as strings. */
export const TICKER_URL = "https://api.bitkub.com/api/v3/market/ticker";
/** How long a fresh copy is reused: the file changes no more often than this. */
const FRESH_SECONDS = 900;
/** A last-good copy outlives the upstream being down for a week. */
const LAST_GOOD_SECONDS = 7 * 24 * 60 * 60;
/** Give up on Bitkub after this long: a slow upstream is a failed one here. */
const TIMEOUT_MS = 8000;

/** The coins people hold, in the app's words. Anything else is named by its symbol. */
const NAMES = {
  BTC: ["Bitcoin", "บิตคอยน์"],
  ETH: ["Ethereum", "อีเธอเรียม"],
  USDT: ["Tether", "เทเธอร์"],
  XRP: ["XRP", "XRP"],
  BNB: ["BNB", "BNB"],
  SOL: ["Solana", "โซลานา"],
  DOGE: ["Dogecoin", "โดชคอยน์"],
  ADA: ["Cardano", "คาร์ดาโน"],
  KUB: ["Bitkub Coin", "บิทคับคอยน์"],
  USDC: ["USD Coin", "USD Coin"],
};

const SYMBOL = /^[A-Z0-9]{1,15}$/;
const PRICE = /^\d+(\.\d+)?$/;
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": `public, max-age=${FRESH_SECONDS}`,
  "access-control-allow-origin": "*",
};

/**
 * A Bitkub price as the ADR's decimal string: at most 8 fraction digits, cut and never
 * rounded, with no trailing fraction zeros and no bare dot. Null when the row breaks the
 * grammar or is zero. String arithmetic only, so no float ever touches a price.
 */
export function priceString(raw) {
  if (typeof raw !== "string" || !PRICE.test(raw)) return null;
  const dot = raw.indexOf(".");
  const whole = dot === -1 ? raw : raw.slice(0, dot);
  const fraction = dot === -1 ? "" : raw.slice(dot + 1, dot + 1 + 8).replace(/0+$/, "");
  const price = fraction.length > 0 ? `${whole}.${fraction}` : whole;
  // A price that truncates to zero has no value to hold: all of its digits were zeros.
  return /[1-9]/.test(price) ? price : null;
}

/** The instant as RFC 3339 in Bangkok time (+07:00), no milliseconds, whatever the runtime's zone. */
export function bangkokStamp(now) {
  const instant = now instanceof Date ? now : new Date(now);
  // Shift the UTC clock by seven hours and read it back as UTC: the wall time a person in
  // Bangkok sees, with no dependence on the host's time zone or its tz database.
  const shifted = new Date(instant.getTime() + 7 * 60 * 60 * 1000).toISOString();
  return `${shifted.slice(0, 19)}+07:00`;
}

/** The ADR's crypto file, built from Bitkub's ticker rows. Throws when no row survives. */
export function buildCryptoFile(tickerJson, now) {
  if (!Array.isArray(tickerJson)) throw new Error("ticker is not a list");
  const asOf = bangkokStamp(now);
  const instruments = [];
  for (const row of tickerJson) {
    const pair = typeof row?.symbol === "string" ? row.symbol : "";
    if (!pair.endsWith("_THB")) continue;
    const symbol = pair.slice(0, -"_THB".length).toUpperCase();
    if (!SYMBOL.test(symbol)) continue;
    const priceThb = priceString(row.last);
    if (priceThb === null) continue;
    const [nameEn, nameTh] = NAMES[symbol] ?? [symbol, symbol];
    instruments.push({ symbol, nameEn, nameTh, priceThb, priceAsOf: asOf });
  }
  if (instruments.length === 0) throw new Error("no THB prices in the ticker");
  instruments.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  return { schema: 1, assetClass: "crypto", builtAt: asOf, instruments };
}

/** Bitkub's ticker, within the timeout. Throws on a network error, a non-2xx or a body that is not JSON. */
async function fetchTicker(fetchImpl) {
  const res = await fetchImpl(TICKER_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Bitkub answered ${res.status}`);
  return res.json();
}

function methodNotAllowed(method) {
  return new Response(method === "HEAD" ? null : "method not allowed", {
    status: 405,
    headers: { allow: "GET, HEAD" },
  });
}

function notFound(method) {
  return new Response(method === "HEAD" ? null : "not found", {
    status: 404,
    headers: { "cache-control": "no-store" },
  });
}

/** The file as the app reads it, with the ADR's headers. HEAD answers the headers and no body. */
function jsonResponse(body, method, stale = false) {
  const headers = new Headers(JSON_HEADERS);
  if (stale) headers.set("x-price-feed", "stale");
  return new Response(method === "HEAD" ? null : body, { headers });
}

/** Store the file under both keys. A cache that refuses a put never fails the answer. */
async function store(cache, body) {
  if (!cache) return;
  const fresh = new Response(body, {
    headers: { "cache-control": `public, max-age=${FRESH_SECONDS}` },
  });
  const lastGood = new Response(body, {
    headers: { "cache-control": `public, max-age=${LAST_GOOD_SECONDS}` },
  });
  await Promise.allSettled([
    cache.put(new Request(CRYPTO_URL), fresh),
    cache.put(new Request(LAST_GOOD_URL), lastGood),
  ]);
}

/** The stored file's text, or null when a key has nothing usable. */
async function readCache(cache, url) {
  if (!cache) return null;
  const hit = await cache.match(new Request(url));
  if (!hit) return null;
  const body = await hit.text();
  return body.length > 0 ? body : null;
}

/**
 * One request for the price feed. `deps.fetch` and `deps.cache` are the Worker's fetch and
 * `caches.default` (tests inject fakes), and `deps.now` fixes the clock. Only GET and HEAD
 * are answered, and only v1/crypto.json: the query string never changes the answer or the
 * cache key. A fresh copy is served for 15 minutes; when Bitkub fails the last good copy is
 * served with `X-Price-Feed: stale`, and a 503 waits 15 minutes when there is none.
 */
export async function handlePrices(request, ctx, deps = {}) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return methodNotAllowed(method);
  if (new URL(request.url).pathname !== CRYPTO_PATH) return notFound(method);

  const cache = deps.cache ?? (typeof caches === "undefined" ? null : caches.default);
  const fresh = await readCache(cache, CRYPTO_URL);
  if (fresh !== null) return jsonResponse(fresh, method);

  let body = null;
  try {
    const ticker = await fetchTicker(deps.fetch ?? fetch);
    const now = deps.now ? deps.now() : Date.now();
    body = JSON.stringify(buildCryptoFile(ticker, now));
  } catch (error) {
    // Nothing from the request is logged (no IP, headers or query), only why the upstream failed.
    console.warn(`price feed: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (body !== null) {
    const put = store(cache, body);
    if (ctx?.waitUntil) ctx.waitUntil(put);
    else await put;
    return jsonResponse(body, method);
  }

  const lastGood = await readCache(cache, LAST_GOOD_URL);
  if (lastGood !== null) return jsonResponse(lastGood, method, true);

  return new Response(method === "HEAD" ? null : "price feed unavailable", {
    status: 503,
    headers: { "retry-after": String(FRESH_SECONDS), "cache-control": "no-store" },
  });
}
