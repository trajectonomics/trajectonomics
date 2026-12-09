/**
 * `refuse` answers 503 without forwarding, so the relay never sees the request. `lose-reply` forwards
 * it, so the relay acts on it, and then answers 502: the request landed and the reply did not.
 */
export type FaultMode = "refuse" | "lose-reply"

/** A fault for the next request whose method and path (with its query) match. */
export type Fault = { readonly method: string; readonly path: RegExp; readonly mode: FaultMode }

/** Takes the first pending fault that matches, so each fault fires once. */
export function takeFault(faults: Fault[], method: string, path: string): Fault | undefined {
	// `search` ignores a `g` flag's `lastIndex`, which `test` would carry from one call to the next.
	const index = faults.findIndex(
		(fault) => fault.method === method && path.search(fault.path) !== -1,
	)
	if (index === -1) return undefined
	const [fault] = faults.splice(index, 1)
	return fault
}
