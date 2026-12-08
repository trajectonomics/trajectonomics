import { Database } from "bun:sqlite"
import { join } from "node:path"
import { isAppError } from "../../errors"
import type { Captured } from "../../test-support"
import { cryptoRandom } from "../random"
import type { RelayClient } from "../relay/client"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import type { Session } from "./session"
import { freshHome, setUpLocal } from "./session-testing"

/** Wraps a path's failure into the command's envelope, as the contract test's `probed` does. */
export type Probe = (path: () => Promise<unknown>) => () => Promise<Captured>

/** The password the driver triggers set up with. */
export const PASSWORD: string = "Ocelot-Harbor-Quill-9162"

/** The clock the driver triggers run on. */
export const NOW: () => number = (): number => Date.parse("2026-01-02T00:00:00.000Z")

/** A device set up for a trigger, or the setup's own failure, which must not be hidden. */
export async function device(relay: RelayClient): Promise<Session> {
	const session = await setUpLocal(relay, NOW)
	if (isAppError(session)) throw new Error(JSON.stringify(session.body))
	return session
}

/** A new ledger with no sync state, and the handles a driver call takes on it. */
export function fresh(relay: RelayClient): {
	readonly home: string
	readonly db: Database
	readonly relay: RelayClient
	readonly now: () => number
	readonly random: typeof cryptoRandom
} {
	const home = freshHome()
	return { home, db: new Database(join(home, "traj.db")), relay, now: NOW, random: cryptoRandom }
}

/** A relay whose account already owns a space this device does not hold. */
export function ownedSpaceRelay(): RelayClient {
	return stubRelay({
		me: async () => ({
			ok: true,
			status: 200,
			body: {
				account_id: "local",
				generation: null,
				keys: null,
				keys_held: false,
				spaces: [{ space_id: "ab".repeat(16), role: "owner" }],
			},
			generation: null,
		}),
	})
}

/** A relay that is restoring its keys: the account's bundle is held back. */
export function restoringRelay(): RelayClient {
	return emptyRelay({
		me: async () => ({
			ok: true,
			status: 200,
			body: { account_id: "local", generation: null, keys: null, keys_held: true, spaces: [] },
			generation: null,
		}),
	})
}
