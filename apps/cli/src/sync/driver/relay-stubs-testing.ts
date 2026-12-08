import type { RelayClient } from "../relay/client"
import type { RelayFailure } from "../relay/transport"
import { GENERATION } from "./session-testing"

/** A relay that refuses every request as unreachable, except the calls the test names. */
export function stubRelay(parts: Partial<RelayClient>): RelayClient {
	const unreachable = async (): Promise<RelayFailure> => ({
		ok: false,
		code: "sync_relay_unreachable",
	})
	return {
		me: unreachable,
		putKeys: unreachable,
		createSpace: unreachable,
		readLog: unreachable,
		appendLog: unreachable,
		pull: unreachable,
		push: unreachable,
		...parts,
	} as RelayClient
}

/** A relay that holds an empty space and an account with no keys: the pull and the log answer with nothing. */
export function emptyRelay(parts: Partial<RelayClient> = {}): RelayClient {
	const body = {
		account_id: "local",
		generation: GENERATION,
		keys: null,
		keys_held: false,
		spaces: [],
	}
	return stubRelay({
		me: async () => ({ ok: true, status: 200, body, generation: GENERATION }),
		readLog: async () => ({
			ok: true,
			status: 200,
			body: { entries: [], envelopes: [], more: false },
			generation: GENERATION,
		}),
		pull: async () => ({
			ok: true,
			status: 200,
			body: { changes: [], cursor: 0, more: false },
			generation: GENERATION,
		}),
		...parts,
	})
}
