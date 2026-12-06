// Guards the holding picture resolver (ADR 0016): a coin's or fund house's bundled image, a
// ticker badge when the app has none, and the asset-class icon for gold.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  CRYPTO_ICON_SYMBOLS,
  FUND_HOUSE_PREFIXES,
  instrumentPicture,
  tickerText,
} from "../../src/lib/instrumentIcons.ts";

const MANIFEST = new URL("../../docs/design/instrument-icons/manifest.json", import.meta.url);
const ICON_DIR = new URL("../../static/instrument-icons/crypto/", import.meta.url);

/** A WebP's canvas size, read from its VP8, VP8L or VP8X chunk header (no dependency). */
function webpSize(bytes) {
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF", "not a RIFF file");
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP", "not a WebP file");
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    // Lossy: a 3-byte frame tag, the 3-byte start code, then 14-bit width and height.
    assert.deepEqual([...bytes.subarray(23, 26)], [0x9d, 0x01, 0x2a], "not a VP8 key frame");
    return {
      width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
      height: (bytes[28] | (bytes[29] << 8)) & 0x3fff,
    };
  }
  if (chunk === "VP8L") {
    // Lossless: a 0x2f signature, then 14-bit width-1 and 14-bit height-1.
    assert.equal(bytes[20], 0x2f, "not a VP8L stream");
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    // Extended: a flags byte and three reserved bytes, then 24-bit canvas width-1 and height-1.
    return {
      width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
      height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
    };
  }
  assert.fail(`unexpected WebP chunk ${chunk}`);
}

test("the module lists exactly the manifest's coins, in its order", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  assert.equal(manifest.license, "CC0-1.0");
  assert.equal(manifest.tag, "v0.18.1");
  assert.equal(manifest.crypto.length, 35);
  assert.deepEqual(CRYPTO_ICON_SYMBOLS, manifest.crypto);
  for (const symbol of CRYPTO_ICON_SYMBOLS) assert.equal(symbol, symbol.toUpperCase());
});

test("a listed coin shows its bundled logo", () => {
  for (const symbol of ["BTC", "ETH", "SOL"]) {
    assert.deepEqual(instrumentPicture("crypto", symbol, symbol), {
      kind: "image",
      src: `/instrument-icons/crypto/${symbol.toLowerCase()}.webp`,
    });
  }
  // Typed in the add form in lower case, before the backend upper-cases it.
  assert.deepEqual(instrumentPicture("crypto", "btc", "btc"), {
    kind: "image",
    src: "/instrument-icons/crypto/btc.webp",
  });
});

test("a coin the set lacks falls back to its ticker", () => {
  for (const symbol of ["KUB", "SHIB", "PEPE"]) {
    assert.deepEqual(instrumentPicture("crypto", symbol, symbol), {
      kind: "ticker",
      text: symbol,
    });
  }
});

test("a fund shows its house's bundled icon", () => {
  const houses = [
    ["K-USA-A(A)", "/invest-icons/kmyfunds.webp"],
    ["KT-PRECIOUS", "/invest-icons/ktamfunds.webp"],
    ["KF-GTECH", "/invest-icons/krungsrifunds.webp"],
    ["KKP NDQ100-H", "/bank-icons/kkp.webp"],
    ["SCBSET", "/invest-icons/scbamfundclick.webp"],
    ["B-INNOTECH", "/invest-icons/bblam.webp"],
    ["PRINCIPAL GEQ-A", "/invest-icons/principalth.webp"],
    ["CIMB-PRINCIPAL GTECH", "/invest-icons/principalth.webp"],
    ["ES-GTECH", "/invest-icons/eastspring.webp"],
    ["ONE-UGG-RA", "/invest-icons/oneam.webp"],
    ["LHGOLD", "/invest-icons/lhfund.webp"],
    ["TISCOGT", "/invest-icons/tiscofunds.webp"],
    ["UOBSA", "/invest-icons/uobam.webp"],
  ];
  for (const [symbol, src] of houses) {
    assert.deepEqual(instrumentPicture("fund", symbol, symbol), { kind: "image", src }, symbol);
  }
});

test("a fund-house icon matches the symbol, not the holding's name", () => {
  assert.deepEqual(instrumentPicture("fund", "K-USA-A(A)", "My fund"), {
    kind: "image",
    src: "/invest-icons/kmyfunds.webp",
  });
});

test("a longer prefix wins: KT is not K-, and KKP is neither K- nor KT", () => {
  // No two codes here collide on their first character, so the list's longest-first order is
  // what keeps the table honest when one is added.
  assert.equal(FUND_HOUSE_PREFIXES.length, 13);
  const prefixes = FUND_HOUSE_PREFIXES.map((house) => house.prefix);
  assert.deepEqual(prefixes, [...prefixes].sort((a, b) => b.length - a.length), "longest first");
  assert.deepEqual(instrumentPicture("fund", "KT-PRECIOUS", "KT-PRECIOUS"), {
    kind: "image",
    src: "/invest-icons/ktamfunds.webp",
  });
  assert.deepEqual(instrumentPicture("fund", "KKP NDQ100-H", "KKP NDQ100-H"), {
    kind: "image",
    src: "/bank-icons/kkp.webp",
  });
});

test("an unknown fund falls back to its 4-character ticker", () => {
  assert.deepEqual(instrumentPicture("fund", "MYFUND", "MYFUND"), {
    kind: "ticker",
    text: "MYFU",
  });
});

test("stocks show a ticker", () => {
  assert.deepEqual(instrumentPicture("stock", "PTT", "PTT"), { kind: "ticker", text: "PTT" });
  assert.deepEqual(instrumentPicture("stock", "AAPL", "Apple"), {
    kind: "ticker",
    text: "AAPL",
  });
});

test("gold keeps its asset-class icon", () => {
  assert.deepEqual(instrumentPicture("gold", "GOLD", "Gold"), { kind: "class" });
  assert.deepEqual(instrumentPicture("gold", "", ""), { kind: "class" });
});

test("a Thai name shows its first character", () => {
  assert.deepEqual(instrumentPicture("fund", "ทองคำแท่ง", "ทองคำแท่ง"), {
    kind: "ticker",
    text: "ท",
  });
  assert.equal(tickerText("ทองคำแท่ง", "ทองคำแท่ง"), "ท");
});

test("with the bank icons off, a fund falls back to its ticker but crypto keeps its logo", () => {
  assert.deepEqual(instrumentPicture("fund", "K-USA-A(A)", "K-USA-A(A)", false), {
    kind: "ticker",
    text: "K",
  });
  assert.deepEqual(instrumentPicture("crypto", "BTC", "BTC", false), {
    kind: "image",
    src: "/instrument-icons/crypto/btc.webp",
  });
});

test("every manifest coin ships a 96x96 WebP", () => {
  assert.ok(existsSync(ICON_DIR), "static/instrument-icons/crypto/ exists");
  for (const symbol of CRYPTO_ICON_SYMBOLS) {
    const file = new URL(`${symbol.toLowerCase()}.webp`, ICON_DIR);
    assert.ok(existsSync(file), `${symbol} has static/instrument-icons/crypto/${symbol.toLowerCase()}.webp`);
    assert.deepEqual(webpSize(readFileSync(file)), { width: 96, height: 96 }, symbol);
  }
});

test("a pasted en or em dash in a fund code reads as its hyphen", () => {
  assert.deepEqual(instrumentPicture("fund", "B–INNOTECH", "B–INNOTECH"), {
    kind: "image",
    src: "/invest-icons/bblam.webp",
  });
  assert.deepEqual(instrumentPicture("fund", "K—USA-A(A)", "K—USA-A(A)"), {
    kind: "image",
    src: "/invest-icons/kmyfunds.webp",
  });
});
