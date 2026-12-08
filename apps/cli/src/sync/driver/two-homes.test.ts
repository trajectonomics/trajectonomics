import { Database } from "bun:sqlite"
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { isAppError } from "../../errors"
import { must, mustOpen, steppingClock } from "../../store/testing"
import { readKeys } from "../keys/keys-io"
import type { RelayClient } from "../relay/client"
import type { TestRelay } from "../relay/test-relay"
import { builtLedger } from "../store/mirror-testing"
import { pullCycle } from "./cycle"
import { initSync } from "./init"
import { joinSync } from "./join"
import { pushLeaf } from "./push"
import { ambientOf, digestOf, exportOf, PASSWORD, startRelayClient } from "./relay-testing"
import { type Session, sessionOf } from "./session"
import { freshHome } from "./session-testing"

/** Argon2 wraps and unwraps the account's keys, so a test that turns sync on takes several seconds. */
const TIMEOUT_MS = 120_000

let relay: TestRelay
let client: RelayClient

// Every test starts its own relay: the one account the relay serves is shared, so a second `init` on the same
// relay would find another device's space.
beforeEach(async () => {
	const started = await startRelayClient()
	relay = started.relay
	client = started.client
})

afterEach(async () => {
	await relay.stop()
})

/** The session a device's keys file and ledger give, on the shared relay client. */
function sessionAt(home: string): Session {
	const keys = readKeys(home)
	if (keys === null || isAppError(keys)) throw new Error("the home has no keys file")
	return sessionOf(ambientOf(home, client), keys)
}

describe("two homes", () => {
	test(
		"a join gives the second home the first home's export, byte for byte",
		async () => {
			const built = builtLedger()
			built.store.close()
			const before = exportOf(built.home)
			const init = must(
				await initSync({
					...ambientOf(built.home, client),
					relayOrigin: relay.origin,
					token: null,
					password: PASSWORD,
				}),
			)
			expect(init.seeded).toBe(true)
			const second = freshHome()
			must(
				await joinSync({
					...ambientOf(second, client),
					relayOrigin: relay.origin,
					token: null,
					secret: { password: PASSWORD },
				}),
			)
			const first = exportOf(built.home)
			expect(first).toBe(before)
			expect(exportOf(second)).toBe(first)
			expect(first.length).toBeGreaterThan(0)
			const bytes = new TextEncoder().encode(first).byteLength
			console.log(`two-homes export: ${bytes} bytes, sha256 ${digestOf(first)}`)
		},
		TIMEOUT_MS,
	)

	test(
		"an edit on either home reaches the other, and the two exports stay identical",
		async () => {
			const built = builtLedger()
			built.store.close()
			must(
				await initSync({
					...ambientOf(built.home, client),
					relayOrigin: relay.origin,
					token: null,
					password: PASSWORD,
				}),
			)
			const second = freshHome()
			must(
				await joinSync({
					...ambientOf(second, client),
					relayOrigin: relay.origin,
					token: null,
					secret: { password: PASSWORD },
				}),
			)
			// The second home adds a transaction through the Store, as `traj` does.
			const store = mustOpen(second, steppingClock("2026-02-01T00:00:00.000Z"))
			must(
				store.addTransaction({
					date: "2026-02-01",
					postings: [
						{ accountId: built.ids.cash, amount: 1000, currency: "THB" },
						{ accountId: built.ids.salary, amount: -1000, currency: "THB" },
					],
				}),
			)
			store.close()
			const pushedSecond = must(await pushLeaf(sessionAt(second)))
			expect(pushedSecond.pushed).toBeGreaterThan(0)
			// The first home renames an account with a raw SQL update, which the sync diff must still see.
			const raw = new Database(join(built.home, "traj.db"))
			raw.run("UPDATE account SET name = ?1 WHERE id = ?2", ["Purse", built.ids.cash])
			raw.close()
			must(await pushLeaf(sessionAt(built.home)))
			must(await pullCycle(sessionAt(second)))
			const first = exportOf(built.home)
			expect(exportOf(second)).toBe(first)
			expect(first).toContain("Purse")
			expect(first).toContain("2026-02-01")
		},
		TIMEOUT_MS,
	)
})
