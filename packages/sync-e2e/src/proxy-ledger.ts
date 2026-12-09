import type { Fault } from "./proxy-faults"
import type { Sent } from "./proxy-forward"

/** One exchange through a proxy: what the phone sent, what came back, and the fault that changed it, if any. */
export type Exchange = {
	readonly method: string
	readonly path: string
	readonly status: number
	readonly requestBody: Uint8Array
	readonly responseBody: Uint8Array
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
): void {
	ledger.exchanges.push({
		method: sent.method,
		path: sent.path,
		status,
		requestBody: sent.body,
		responseBody,
		...(fault === undefined ? {} : { fault }),
	})
}
