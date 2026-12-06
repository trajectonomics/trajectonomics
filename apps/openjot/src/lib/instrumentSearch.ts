// Symbol suggestions for the add-holding forms (ADR 0014). Pure search over the bundled starter
// catalogue and the person's own holdings, plus a lazy, failure-tolerant loader for the catalogue.
// No Svelte, Tauri or path-alias import: the Node tests import this file directly.

export type AssetClass = "fund" | "stock" | "crypto" | "gold";

export interface Instrument {
  symbol: string;
  assetClass: AssetClass;
  market?: "us" | "th";
  nameEn?: string;
  nameTh?: string;
}

export interface Suggestion extends Instrument {
  /** True when the row is one of the person's own holdings, not a catalogue entry. */
  own: boolean;
}

/** One instrument as the platform's stored price file carries it (`price_feed_instruments`). */
export interface FeedInstrumentEntry {
  symbol: string;
  assetClass: string;
  market?: string | null;
  nameEn?: string | null;
  nameTh?: string | null;
}

export interface SearchOptions {
  /** The person's existing holding names, from any Wallet. */
  own: readonly string[];
  catalogue: readonly Instrument[];
  /** When given, catalogue entries outside these asset classes are dropped; own holdings stay. */
  assetClasses?: readonly AssetClass[];
  limit?: number;
}

const ASSET_CLASSES: ReadonlySet<string> = new Set(["fund", "stock", "crypto", "gold"]);
const SEPARATORS = ["-", " ", "&", "("] as const;

/** The form's comparison form: trimmed, inner spaces collapsed, Latin letters upper-cased. */
export function normalizeQuery(text: string): string {
  return text.replace(/\s+/g, " ").trim().toUpperCase();
}

/** Shorter symbols first, then alphabetical, so `K-USA` ranks `K-USA-A(A)` before its siblings. */
function bySymbol(left: { symbol: string }, right: { symbol: string }): number {
  return (
    left.symbol.length - right.symbol.length ||
    (left.symbol < right.symbol ? -1 : left.symbol > right.symbol ? 1 : 0)
  );
}

/** True when a word of `name` starts with `query`, case-insensitively. */
function wordStartsWith(name: string | undefined, query: string): boolean {
  if (name === undefined || name === "") return false;
  const upper = name.toUpperCase();
  let index = upper.indexOf(query);
  while (index !== -1) {
    if (index === 0 || !/[\p{L}\p{N}]/u.test(upper[index - 1])) return true;
    index = upper.indexOf(query, index + 1);
  }
  return false;
}

function catalogueTier(instrument: Instrument, query: string): { tier: number; sub: number } {
  if (instrument.symbol === query) return { tier: 2, sub: 0 };
  if (instrument.symbol.startsWith(query)) {
    // A prefix that ends at a separator (`K-USA` in `K-USA-A(A)`) is a stronger match than one
    // that runs on into another word (`K-USA` in `K-USARMF`).
    const next = instrument.symbol[query.length];
    const boundary = next === undefined || !/[\p{L}\p{N}]/u.test(next);
    return { tier: 3, sub: boundary ? 0 : 1 };
  }
  if (SEPARATORS.some((separator) => instrument.symbol.includes(separator + query))) {
    return { tier: 4, sub: 0 };
  }
  if (wordStartsWith(instrument.nameEn, query) || wordStartsWith(instrument.nameTh, query)) {
    return { tier: 5, sub: 0 };
  }
  if (instrument.symbol.includes(query)) return { tier: 6, sub: 0 };
  return { tier: Number.POSITIVE_INFINITY, sub: 0 };
}

/**
 * Up to `limit` suggestions: the person's own holdings whose symbol starts with the query first,
 * then the catalogue's exact symbol, symbol prefix, symbol after a separator, name word prefix
 * and symbol contains. An empty query suggests nothing.
 */
export function searchInstruments(query: string, options: SearchOptions): Suggestion[] {
  const normalized = normalizeQuery(query);
  if (normalized === "") return [];
  const limit = options.limit ?? 6;
  if (limit <= 0) return [];

  const catalogueBySymbol = new Map<string, Instrument>();
  for (const instrument of options.catalogue) {
    if (!catalogueBySymbol.has(instrument.symbol)) catalogueBySymbol.set(instrument.symbol, instrument);
  }

  const own: Suggestion[] = [];
  const seen = new Set<string>();
  for (const name of options.own) {
    const symbol = normalizeQuery(name);
    if (symbol === "" || !symbol.startsWith(normalized) || seen.has(symbol)) continue;
    seen.add(symbol);
    const match = catalogueBySymbol.get(symbol);
    own.push({
      symbol,
      assetClass: match?.assetClass ?? "fund",
      ...(match?.market === undefined ? {} : { market: match.market }),
      ...(match?.nameEn === undefined ? {} : { nameEn: match.nameEn }),
      ...(match?.nameTh === undefined ? {} : { nameTh: match.nameTh }),
      own: true,
    });
  }

  const ranked: { instrument: Instrument; tier: number; sub: number }[] = [];
  for (const instrument of options.catalogue) {
    if (seen.has(instrument.symbol)) continue;
    if (
      options.assetClasses !== undefined &&
      !options.assetClasses.includes(instrument.assetClass)
    ) {
      continue;
    }
    const rank = catalogueTier(instrument, normalized);
    if (rank.tier !== Number.POSITIVE_INFINITY) ranked.push({ instrument, ...rank });
  }
  ranked.sort((left, right) => {
    if (left.tier !== right.tier) return left.tier - right.tier;
    if (left.sub !== right.sub) return left.sub - right.sub;
    // Within one fund family (`K-USA-A(A)`, `K-USA-SSF`), the alphabetical order puts the
    // plain class first; elsewhere the shorter symbol wins, as the design asks.
    if (left.tier === 3 && left.sub === 0) {
      return left.instrument.symbol < right.instrument.symbol
        ? -1
        : left.instrument.symbol > right.instrument.symbol
          ? 1
          : 0;
    }
    return bySymbol(left.instrument, right.instrument);
  });

  const results: Suggestion[] = own.sort(bySymbol);
  for (const { instrument } of ranked) {
    if (results.length >= limit) break;
    results.push({ ...instrument, own: false });
  }
  return results.slice(0, limit);
}

/**
 * The bundled catalogue with the platform's stored feed instruments appended (ADR 0014). A feed
 * row that matches a bundled one (same asset class, market and symbol, ignoring the symbol's
 * case) is dropped, so the app's own names always win.
 */
export function mergeCatalogue(
  bundled: readonly Instrument[],
  feed: readonly FeedInstrumentEntry[],
): Instrument[] {
  const keyOf = (instrument: {
    symbol: string;
    assetClass: string;
    market?: string;
  }): string =>
    `${instrument.assetClass}\u0000${instrument.market ?? ""}\u0000${instrument.symbol.toUpperCase()}`;
  const merged = [...bundled];
  const seen = new Set(bundled.map(keyOf));
  for (const entry of feed) {
    const symbol = entry.symbol.trim();
    if (symbol === "" || !ASSET_CLASSES.has(entry.assetClass)) continue;
    const market = entry.market === "us" || entry.market === "th" ? entry.market : undefined;
    const instrument: Instrument = {
      symbol,
      assetClass: entry.assetClass as AssetClass,
      ...(market === undefined ? {} : { market }),
      ...(entry.nameEn ? { nameEn: entry.nameEn } : {}),
      ...(entry.nameTh ? { nameTh: entry.nameTh } : {}),
    };
    const key = keyOf(instrument);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(instrument);
  }
  return merged;
}

type Fetcher = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * The bundled catalogue under the app's base path, the same way `$lib/assets.ts` addresses it.
 * `$app/paths` is imported only here, so the Node tests can import this module without SvelteKit.
 */
async function catalogueUrl(): Promise<string> {
  try {
    const { base } = await import("$app/paths");
    return `${base}instruments/v1.json`;
  } catch {
    return "/instruments/v1.json";
  }
}

function parseInstrument(value: unknown): Instrument | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const symbol = typeof record.symbol === "string" ? record.symbol.trim() : "";
  if (symbol === "" || typeof record.assetClass !== "string") return null;
  if (!ASSET_CLASSES.has(record.assetClass)) return null;
  const market =
    record.market === "us" || record.market === "th" ? record.market : undefined;
  return {
    symbol,
    assetClass: record.assetClass as AssetClass,
    ...(market === undefined ? {} : { market }),
    ...(typeof record.nameEn === "string" && record.nameEn !== ""
      ? { nameEn: record.nameEn }
      : {}),
    ...(typeof record.nameTh === "string" && record.nameTh !== ""
      ? { nameTh: record.nameTh }
      : {}),
  };
}

function parseCatalogue(value: unknown): Instrument[] {
  if (typeof value !== "object" || value === null) return [];
  const record = value as Record<string, unknown>;
  if (record.schema !== 1 || !Array.isArray(record.instruments)) return [];
  const instruments: Instrument[] = [];
  const seen = new Set<string>();
  for (const entry of record.instruments) {
    const instrument = parseInstrument(entry);
    if (instrument === null || seen.has(instrument.symbol)) continue;
    seen.add(instrument.symbol);
    instruments.push(instrument);
  }
  return instruments;
}

let cataloguePromise: Promise<Instrument[]> | null = null;

/**
 * The catalogue, fetched once and cached for the session. Any failure answers `[]` rather than
 * throwing: the form then stays a plain text input.
 */
export function loadCatalogue(fetcher: Fetcher = fetch): Promise<Instrument[]> {
  if (cataloguePromise === null) {
    cataloguePromise = (async () => {
      try {
        const response = await fetcher(await catalogueUrl());
        if (!response.ok) return [];
        return parseCatalogue(await response.json());
      } catch {
        return [];
      }
    })();
  }
  return cataloguePromise;
}
