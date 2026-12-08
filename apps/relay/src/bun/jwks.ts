import type { JSONWebKeySet } from "jose"

/** How long a fetched JWKS is trusted, in milliseconds (the pattern of `apps/data`). */
export const JWKS_TTL_MS = 3_600_000

/** The shortest gap between two fetches of one issuer, in milliseconds. */
export const JWKS_REFRESH_MS = 60_000

/** The oldest set served while the issuer's JWKS cannot be fetched, in milliseconds. */
export const JWKS_MAX_STALE_MS = 86_400_000

const JWKS_TIMEOUT_MS = 5_000

/** Thrown when the issuer's JWKS cannot be read; the relay answers 503 instead of 401. */
export class JwksUnavailableError extends Error {
	constructor() {
		super("the issuer's JWKS is unavailable")
		this.name = "JwksUnavailableError"
	}
}

export type JwksResult = { readonly set: JSONWebKeySet; readonly fetched: boolean }

/** Reads an issuer's JWKS at an instant, from memory unless it is stale or a refresh is asked. */
export type JwksSource = {
	get(issuer: string, nowMs: number, options?: { readonly refresh?: boolean }): Promise<JwksResult>
}

type Entry = { readonly set: JSONWebKeySet; readonly atMs: number }
type IssuerState = {
	entry?: Entry
	attemptMs?: number
	inflight?: Promise<JwksResult> | undefined
}
type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>

/**
 * A JWKS source over an injected fetch and clock. A set lives an hour, a fetch starts at most once a
 * minute per issuer, a failed refresh falls back to the cached set while it is under a day old, and
 * no cache means unavailable (`503`). A made-up `kid` therefore cannot become a stream of fetches.
 * Concurrent callers share the one fetch in flight.
 */
export function createJwksSource(fetcher: Fetcher): JwksSource {
	const states = new Map<string, IssuerState>()
	return {
		async get(issuer, nowMs, options = {}) {
			const state = states.get(issuer) ?? {}
			states.set(issuer, state)
			const kept = fresh(state, nowMs)
			if (kept !== undefined && options.refresh !== true) return kept
			return refetch(fetcher, issuer, state, nowMs)
		},
	}
}

/** Joins the fetch in flight, or starts one unless a fetch started under a minute ago answers instead. */
function refetch(
	fetcher: Fetcher,
	issuer: string,
	state: IssuerState,
	nowMs: number,
): Promise<JwksResult> {
	if (state.inflight !== undefined) return state.inflight
	const held = throttled(state, nowMs)
	if (held !== undefined) return Promise.resolve(held)
	state.inflight = fetchInto(fetcher, issuer, state, nowMs).finally(() => {
		state.inflight = undefined
	})
	return state.inflight
}

/** Fetches a set into the issuer's state; a failed fetch falls back to the cached set, or is unavailable. */
async function fetchInto(
	fetcher: Fetcher,
	issuer: string,
	state: IssuerState,
	nowMs: number,
): Promise<JwksResult> {
	state.attemptMs = nowMs
	try {
		const set = await fetchSet(fetcher, issuer)
		state.entry = { set, atMs: nowMs }
		return { set, fetched: true }
	} catch {
		const stale = cached(state, nowMs)
		if (stale === undefined) throw new JwksUnavailableError()
		return { set: stale, fetched: false }
	}
}

async function fetchSet(fetcher: Fetcher, issuer: string): Promise<JSONWebKeySet> {
	let response: Response
	try {
		response = await fetcher(`${issuer}/jwks`, { signal: AbortSignal.timeout(JWKS_TIMEOUT_MS) })
	} catch {
		throw new JwksUnavailableError()
	}
	if (!response.ok) throw new JwksUnavailableError()
	const body: unknown = await response.json().catch(() => undefined)
	if (!isKeySet(body)) throw new JwksUnavailableError()
	return body
}

/** A set is usable when it has at least one key object whose `kty` is a string. */
function isKeySet(value: unknown): value is JSONWebKeySet {
	const keys = (value as { keys?: unknown } | null)?.keys
	if (!Array.isArray(keys) || keys.length === 0) return false
	return keys.every((key) => typeof key === "object" && key !== null && typeof key.kty === "string")
}

function cached(state: IssuerState, nowMs: number): JSONWebKeySet | undefined {
	if (state.entry === undefined || nowMs - state.entry.atMs >= JWKS_MAX_STALE_MS) return undefined
	return state.entry.set
}

function fresh(state: IssuerState, nowMs: number): JwksResult | undefined {
	if (state.entry === undefined || nowMs - state.entry.atMs >= JWKS_TTL_MS) return undefined
	return { set: state.entry.set, fetched: false }
}

/** The cached set while a fetch is throttled: a fetch started less than a minute ago. */
function throttled(state: IssuerState, nowMs: number): JwksResult | undefined {
	if (state.attemptMs === undefined || nowMs - state.attemptMs >= JWKS_REFRESH_MS) return undefined
	const set = cached(state, nowMs)
	if (set === undefined) throw new JwksUnavailableError()
	return { set, fetched: false }
}

/** The process-wide source: the global `fetch` over the issuer's `/jwks`. */
export const defaultJwksSource: JwksSource = createJwksSource((url, init) => fetch(url, init))
