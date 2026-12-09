import type { Fault } from "./proxy-faults"
import type { Sent } from "./proxy-forward"

/** One exchange through a proxy: what the phone sent, what came back, and the fault that changed it, if any. */
export type Exchange = {
	readonly method: string
	readonly path: string
	readonly status: number
	readonly requestBody: Uint8Array
	readonly responseBody: Uint8Array
	/** The request line and every header but `Authorization`, which holds the token by design. */
	readonly requestHead: Uint8Array
	/** The status line and the reply's headers. */
	readonly responseHead: Uint8Array
	readonly fault?: string
}

/** What a proxy holds: the faults still pending, and every exchange so far. */
export type Ledger = { faults: Fault[]; exchanges: Exchange[] }

/** The body of a reply that has none. */
export const EMPTY: Uint8Array = new Uint8Array(0)

/** Appends one exchange to the ledger. */
export function record(
	ledger: Ledger,
	sent: Sent,
	status: number,
	responseBody: Uint8Array,
	fault?: string,
	responseHeaders: Headers = new Headers(),
): void {
	ledger.exchanges.push({
		method: sent.method,
		path: sent.path,
		status,
		requestBody: sent.body,
		responseBody,
		requestHead: head(`${sent.method} ${sent.path}`, sent.headers),
		responseHead: head(String(status), responseHeaders),
		...(fault === undefined ? {} : { fault }),
	})
}

/** A first line and the headers, one per line, as bytes to search. `Authorization` is left out. */
function head(first: string, headers: Headers): Uint8Array {
	const lines = [first]
	for (const [name, value] of headers) if (name !== "authorization") lines.push(`${name}: ${value}`)
	return new TextEncoder().encode(lines.join("\n"))
}
