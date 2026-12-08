import { createHash } from "node:crypto"
import { dirname } from "node:path"
import { isAppError } from "../../errors"
import { exportJsonl } from "../../interchange/write"
import { mustOpen, steppingClock } from "../../store/testing"
import { cryptoRandom } from "../random"
import { type RelayClient, relayClient } from "../relay/client"
import { startTestRelay, type TestRelay } from "../relay/test-relay"
import type { Ambient } from "./session"

/** The password the driver tests set up with: it passes `checkPassword`, and tests share it for speed. */
export const PASSWORD: string = "Ocelot-Harbor-Quill-9162"

/** A started relay and a client for it. A test file starts one and stops it in `afterAll`. */
export async function startRelayClient(): Promise<{
	readonly relay: TestRelay
	readonly client: RelayClient
}> {
	const relay = await startTestRelay()
	return { relay, client: relayClient({ origin: relay.origin }) }
}

/**
 * The ambient handles of a ledger home, over the Store's own connection (cli ADR-0095 §3), on the relay the test
 * gives. The connection is closed through `db`, as before.
 */
export function ambientOf(home: string, relay: RelayClient): Ambient {
	return {
		home,
		db: mustOpen(home, steppingClock()).database,
		relay,
		now: () => Date.now(),
		random: cryptoRandom,
	}
}

/** The ledger's canonical export, from a Store opened for the purpose and closed after. */
export function exportOf(home: string): string {
	const store = mustOpen(home, steppingClock())
	const text = exportJsonl(store)
	store.close()
	if (isAppError(text)) throw new Error(JSON.stringify(text.body))
	return text
}

/** The home of a ledger, from the path of its database file. */
export function homeOf(dbPath: string): string {
	return dirname(dbPath)
}

/** The SHA-256 of a text, in hex: the digest a test log prints for each export. */
export function digestOf(text: string): string {
	return createHash("sha256").update(text).digest("hex")
}
