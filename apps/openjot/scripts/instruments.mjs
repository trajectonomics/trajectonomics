#!/usr/bin/env node
// Builds static/instruments/v1.json: the offline starter catalogue behind the add-holding form's
// symbol suggestions (ADR 0014's price feed has the same shape, so it can replace or extend this).
//
//   node scripts/instruments.mjs
//
// Sources and their licences are recorded in the root THIRD_PARTY_NOTICES.md and in the app's
// Open-source licenses screen:
// - Thai mutual funds: Thai SEC open data, data.go.th dataset_11_0002, Open Data Common.
//   The CSV is UTF-8 with a BOM, quoted fields and CRLF line endings.
// - US stocks and ETFs: the names come from SEC EDGAR's company tickers file, which also says
//   which of our hand-written tickers exist. Tickers missing there are dropped and printed.
// - Crypto and gold: OpenJot's own hand-written lists (a ticker and its common name are facts).
//
// The output is compact and sorted by asset class then symbol, so two runs with the same inputs
// differ only in builtAt. No npm dependency: Node's fetch and the two list files.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "static", "instruments", "v1.json");
const US_LIST = join(ROOT, "scripts", "instrument-lists", "us-tickers.txt");
const CRYPTO_LIST = join(ROOT, "scripts", "instrument-lists", "crypto.txt");

const SEC_FUNDS_CSV = "https://dividend.sec.or.th/stat-report/MF_REGIS_TH.csv";
const SEC_EDGAR_JSON = "https://www.sec.gov/files/company_tickers_exchange.json";
const EDGAR_USER_AGENT = "OpenJot instrument catalogue builder support@trajectonomics.com";

const MAX_BYTES = 900 * 1024;

const SOURCES = [
  {
    id: "th-sec-funds",
    attribution:
      "Thai SEC (Securities and Exchange Commission, Thailand), via data.go.th, dataset_11_0002, Open Data Common",
    url: "https://data.go.th/dataset/dataset_11_0002",
  },
  {
    id: "sec-edgar",
    attribution: "U.S. Securities and Exchange Commission (SEC), EDGAR company tickers",
    url: SEC_EDGAR_JSON,
  },
];

/** A CSV parser for the SEC file: quoted fields with doubled quotes, CRLF, and a BOM. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function columnMap(header) {
  const map = new Map();
  for (const [index, name] of header.entries()) map.set(name.trim(), index);
  return map;
}

function cell(row, columns, name) {
  const index = columns.get(name);
  return index === undefined ? "" : (row[index] ?? "").trim();
}

/** The SEC's registered rows, one instrument per fund class symbol. */
function fundInstruments(csvText) {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("the SEC CSV has no data rows");
  const columns = columnMap(rows[0]);
  for (const name of ["fund_status", "proj_thai_name", "proj_abbr_name", "fund_class_name"]) {
    if (!columns.has(name)) throw new Error(`the SEC CSV has no ${name} column`);
  }

  const instruments = [];
  const bySymbol = new Map();
  const classDuplicatesProject = new Set();
  for (const row of rows.slice(1)) {
    if (cell(row, columns, "fund_status") !== "จดทะเบียน") continue;
    const project = cell(row, columns, "proj_abbr_name");
    const className = cell(row, columns, "fund_class_name");
    const rawSymbol = className !== "" && className !== "-" ? className : project;
    const symbol = rawSymbol.toUpperCase().trim();
    if (symbol === "" || bySymbol.has(symbol)) continue;
    const nameTh = cell(row, columns, "proj_thai_name");
    const instrument = { symbol, assetClass: "fund", ...(nameTh === "" ? {} : { nameTh }) };
    bySymbol.set(symbol, instrument);
    instruments.push(instrument);
    if (className !== "" && className !== "-" && className.toUpperCase() === project.toUpperCase()) {
      classDuplicatesProject.add(symbol);
    }
  }
  return { instruments, classDuplicatesProject };
}

/** The hand-written US tickers, named by EDGAR or, for an ETF EDGAR does not list, by the list itself. */
function usInstruments(listText, edgarJson) {
  const handNames = new Map();
  const tickers = listText
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, "").trim())
    .filter((line) => line !== "")
    .map((line) => {
      const separator = line.indexOf("|");
      if (separator === -1) return line.toUpperCase();
      const ticker = line.slice(0, separator).trim().toUpperCase();
      const name = line.slice(separator + 1).trim();
      if (name !== "") handNames.set(ticker, name);
      return ticker;
    });
  if (tickers.length === 0) throw new Error("scripts/instrument-lists/us-tickers.txt is empty");

  const parsed = JSON.parse(edgarJson);
  if (!Array.isArray(parsed.data)) throw new Error("EDGAR's company tickers file has no data");
  const byTicker = new Map();
  for (const entry of parsed.data) {
    const ticker = typeof entry?.[2] === "string" ? entry[2].toUpperCase() : "";
    const name = typeof entry?.[1] === "string" ? entry[1].trim() : "";
    if (ticker !== "" && name !== "" && !byTicker.has(ticker)) byTicker.set(ticker, name);
  }

  const instruments = [];
  const seen = new Set();
  const missing = [];
  for (const ticker of tickers) {
    if (seen.has(ticker)) continue;
    seen.add(ticker);
    const name = byTicker.get(ticker) ?? handNames.get(ticker);
    if (name === undefined) {
      missing.push(ticker);
      continue;
    }
    instruments.push({ symbol: ticker, assetClass: "stock", market: "us", nameEn: name });
  }
  return { instruments, missing };
}

/** `SYMBOL|Name` lines, upper-cased symbols. */
function cryptoInstruments(listText) {
  const instruments = [];
  const seen = new Set();
  const lines = listText.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const trimmed = line.replace(/#.*/, "").trim();
    if (trimmed === "") continue;
    const separator = trimmed.indexOf("|");
    if (separator === -1) {
      throw new Error(`scripts/instrument-lists/crypto.txt line ${index + 1} has no |`);
    }
    const symbol = trimmed.slice(0, separator).trim().toUpperCase();
    const nameEn = trimmed.slice(separator + 1).trim();
    if (symbol === "" || nameEn === "") {
      throw new Error(`scripts/instrument-lists/crypto.txt line ${index + 1} is incomplete`);
    }
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    instruments.push({ symbol, assetClass: "crypto", nameEn });
  }
  return instruments;
}

/** ADR 0014's two gold instruments. */
function goldInstruments() {
  return [
    {
      symbol: "GOLD965",
      assetClass: "gold",
      nameEn: "Gold bar 96.5% (baht weight)",
      nameTh: "ทองคำแท่ง 96.5%",
    },
    {
      symbol: "GOLD9999G",
      assetClass: "gold",
      nameEn: "Gold 99.99% (gram)",
      nameTh: "ทองคำ 99.99% (กรัม)",
    },
  ];
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortInstruments(instruments) {
  return instruments.sort(
    (left, right) =>
      compareText(left.assetClass, right.assetClass) || compareText(left.symbol, right.symbol),
  );
}

function serialize(instruments) {
  return JSON.stringify({
    schema: 1,
    builtAt: new Date().toISOString(),
    sources: SOURCES,
    instruments,
  });
}

async function download(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

const [csvText, edgarJson] = await Promise.all([
  download(SEC_FUNDS_CSV),
  download(SEC_EDGAR_JSON, { "user-agent": EDGAR_USER_AGENT }),
]);

const { instruments: funds, classDuplicatesProject } = fundInstruments(csvText);
const { instruments: us, missing } = usInstruments(readFileSync(US_LIST, "utf8"), edgarJson);
const crypto = cryptoInstruments(readFileSync(CRYPTO_LIST, "utf8"));
const gold = goldInstruments();

// A symbol names one instrument in the app (ADR 0014's instrument key). A Thai fund can be
// tickered like a coin or ETF (the SEC file has a fund UNI and a fund GLD), so a collision keeps
// the more specific class: gold, then crypto, then a US stock, then a fund.
const CLASS_PRIORITY = { fund: 0, stock: 1, crypto: 2, gold: 3 };
const bySymbol = new Map();
const duplicates = [];
for (const instrument of [...funds, ...us, ...crypto, ...gold]) {
  const existing = bySymbol.get(instrument.symbol);
  if (existing === undefined) {
    bySymbol.set(instrument.symbol, instrument);
  } else if (CLASS_PRIORITY[instrument.assetClass] > CLASS_PRIORITY[existing.assetClass]) {
    bySymbol.set(instrument.symbol, instrument);
    duplicates.push(`${instrument.symbol} (${instrument.assetClass} over ${existing.assetClass})`);
  } else {
    duplicates.push(`${instrument.symbol} (kept ${existing.assetClass}, dropped ${instrument.assetClass})`);
  }
}

let instruments = sortInstruments([...bySymbol.values()]);
let json = serialize(instruments);
let droppedFunds = 0;
if (Buffer.byteLength(json) > MAX_BYTES) {
  const kept = instruments.filter(
    (instrument) =>
      instrument.assetClass !== "fund" || !classDuplicatesProject.has(instrument.symbol),
  );
  droppedFunds = instruments.length - kept.length;
  instruments = kept;
  json = serialize(instruments);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, json);

const counts = { fund: 0, stock: 0, crypto: 0, gold: 0 };
for (const instrument of instruments) counts[instrument.assetClass] += 1;
const size = Buffer.byteLength(json);
console.log(`wrote ${OUT}`);
console.log(`size ${size} bytes (${(size / 1024).toFixed(1)} KB)`);
console.log(`counts funds ${counts.fund}, stocks ${counts.stock}, crypto ${counts.crypto}, gold ${counts.gold}`);
if (missing.length > 0) {
  console.log(`dropped US tickers with no name (not in EDGAR, none in the list): ${missing.join(" ")}`);
} else {
  console.log("dropped US tickers with no name (not in EDGAR, none in the list): none");
}
if (duplicates.length > 0) {
  console.log(`resolved symbol collisions: ${duplicates.join("; ")}`);
}
if (droppedFunds > 0) {
  console.log(`dropped ${droppedFunds} funds whose class symbol duplicates its project (over 900 KB)`);
}
if (size > MAX_BYTES) {
  console.error(`the catalogue is still over 900 KB (${size} bytes)`);
  process.exitCode = 1;
}
