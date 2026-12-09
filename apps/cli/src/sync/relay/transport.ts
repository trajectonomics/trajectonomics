import { boundedText } from "./bounded-text"
/** A request the relay never answered: a network error, a refused connection or a timeout. */
export type RelayUnreachable = { readonly ok: false; readonly code: "sync_relay_unreachable" }

/**
 * A relay answer that is not a success: any non-2xx status, or a 2xx body this client cannot read.
 * `error` is the relay's own `error` word, `stale` for a push's `{stale}` body, or null when it states none.
 * `detail` is the body the relay sent, as JSON, or null.
 */
export type RelayRefused = {
	readonly ok: false
	readonly code: "sync_relay_refused"
	readonly status: number
	readonly error: string | null
	readonly detail: unknown
}

export type RelayFailure = RelayUnreachable | RelayRefused

/** A relay call's result: the decoded body and the storage generation on a 2xx, or the failure. */
export type RelayReply<T> =
	| {
			readonly ok: true
			readonly status: number
			readonly body: T
			readonly generation: string | null
	  }
	| RelayFailure

/** What every request needs: the relay's origin, the bearer token if any, the fetch and the timeout. */
export type Transport = {
	readonly origin: string
	readonly token: string | null
	readonly fetcher: typeof fetch
	readonly timeoutMs: number
}

/** A request that got an answer: its status, its `Sync-Generation` header and its body text. */
export type Sent = {
	readonly ok: true
	readonly status: number
	readonly generation: string | null
	readonly text: string
}

const UNREACHABLE: RelayUnreachable = { ok: false, code: "sync_relay_unreachable" }

/**
 * Sends one request and returns the answer's status, generation and text. Every network outcome is the
 * typed `sync_relay_unreachable`. The request carries no `Origin` header and never follows a redirect
 * (relay ADR 0001, decision 15: a page can't reach the relay through a cross-site request).
 */
export async function send(
	transport: Transport,
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	body?: unknown,
): Promise<Sent | RelayUnreachable> {
	try {
		const response = await transport.fetcher(
			`${transport.origin}${path}`,
			requestInit(transport, method, body),
		)
		return {
			ok: true,
			status: response.status,
			generation: generationOf(response.headers.get("Sync-Generation")),
			text: await boundedText(response),
		}
	} catch {
		return UNREACHABLE
	}
}

function requestInit(transport: Transport, method: string, body: unknown): RequestInit {
	const headers = new Headers({ Accept: "application/json" })
	if (body !== undefined) headers.set("Content-Type", "application/json")
	if (transport.token !== null) headers.set("Authorization", `Bearer ${transport.token}`)
	return {
		method,
		headers,
		redirect: "manual",
		signal: AbortSignal.timeout(transport.timeoutMs),
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	}
}

/** The `Sync-Generation` header as lowercase hex, or null when it is absent or is not hex. */
function generationOf(header: string | null): string | null {
	return header !== null && /^[0-9a-fA-F]+$/.test(header) ? header.toLowerCase() : null
}
