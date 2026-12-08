import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import type { KeysFile } from "../keys/keys-file"
import { readKeys } from "../keys/keys-io"
import type { RelayClient } from "../relay/client"
import type { TestRelay } from "../relay/test-relay"
import type { RelayFailure } from "../relay/transport"
import { builtLedger } from "../store/mirror-testing"
import { initSync } from "./init"
import { joinSync } from "./join"
import { emptyRelay } from "./relay-stubs-testing"
import { ambientOf, exportOf, PASSWORD, startRelayClient } from "./relay-testing"
import { freshHome, NO_RELAY, otherWriterAddsAccount, setUpLocal } from "./session-testing"
import { syncStatus } from "./status"

/** Argon2 wraps and unwraps the account's keys, so a test that turns sync on takes several seconds. */
const TIMEOUT_MS = 120_000
const UNREACHABLE: RelayFailure = { ok: false, code: "sync_relay_unreachable" }
const WRONG_PASSWORD = "Heron-Lantern-Basin-4471"

let relay: TestRelay
let client: RelayClient

// Each test starts its own relay: the account the relay serves is shared, so a second `init` on one relay
// would find the first test's space.
beforeEach(async () => {
	const started = await startRelayClient()
	relay = started.relay
	client = started.client
})

afterEach(async () => {
	await relay.stop()
})

/** The code of a driver's error, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** The keys file a home holds, which a test expects to find. */
function keysOf(home: string): KeysFile {
	const keys = readKeys(home)
	if (keys === null || isAppError(keys)) throw new Error("the home has no keys file")
	return keys
}

/** A relay whose first `createSpace` call is cut off as unreachable, as a dropped connection leaves it. */
function cutOffCreateSpace(base: RelayClient): RelayClient {
	let calls = 0
	return {
		...base,
		createSpace: (entry, envelopes) => {
			calls += 1
			return calls === 1 ? Promise.resolve(UNREACHABLE) : base.createSpace(entry, envelopes)
		},
	}
}

describe("init resumes", () => {
	test(
		"a run cut off at createSpace is finished by the next run, with the same keys and recovery key",
		async () => {
			const built = builtLedger()
			built.store.close()
			const before = exportOf(built.home)
			const first = await initSync({
				...ambientOf(built.home, cutOffCreateSpace(client)),
				relayOrigin: relay.origin,
				token: null,
				password: PASSWORD,
			})
			expect(codeOf(first)).toBe("sync_relay_unreachable")
			const pending = keysOf(built.home)
			expect(pending.pendingRecoveryKey).not.toBeNull()
			const done = must(
				await initSync({
					...ambientOf(built.home, client),
					relayOrigin: relay.origin,
					token: null,
					password: PASSWORD,
				}),
			)
			expect(done.deviceId).toBe(pending.deviceId)
			expect(done.recoveryKey).toBe(pending.pendingRecoveryKey)
			expect(done.seeded).toBe(true)
			expect(exportOf(built.home)).toBe(before)
			// init never removes the key itself: the first pull, push or approve does (ADR-0095 §2).
			expect(keysOf(built.home).pendingRecoveryKey).toBe(done.recoveryKey)
		},
		TIMEOUT_MS,
	)

	test(
		"a rerun with the wrong password is refused, and the keys file is kept as it was",
		async () => {
			const built = builtLedger()
			built.store.close()
			const first = await initSync({
				...ambientOf(built.home, cutOffCreateSpace(client)),
				relayOrigin: relay.origin,
				token: null,
				password: PASSWORD,
			})
			expect(codeOf(first)).toBe("sync_relay_unreachable")
			const kept = keysOf(built.home)
			const refused = await initSync({
				...ambientOf(built.home, client),
				relayOrigin: relay.origin,
				token: null,
				password: WRONG_PASSWORD,
			})
			expect(codeOf(refused)).toBe("sync_password_wrong")
			expect(keysOf(built.home)).toEqual(kept)
		},
		TIMEOUT_MS,
	)
})

describe("join refuses", () => {
	test("a home that is already set up, and a home that already has rows", async () => {
		const set = must(await setUpLocal(emptyRelay()))
		const setUp = await joinSync({
			home: set.home,
			db: set.db,
			relay: set.relay,
			now: set.now,
			random: set.random,
			relayOrigin: NO_RELAY,
			token: null,
			secret: { password: PASSWORD },
		})
		expect(codeOf(setUp)).toBe("sync_already_set_up")
		const rows = freshHome()
		otherWriterAddsAccount(rows, "Savings")
		const withRows = await joinSync({
			...ambientOf(rows, emptyRelay()),
			relayOrigin: NO_RELAY,
			token: null,
			secret: { password: PASSWORD },
		})
		expect(codeOf(withRows)).toBe("sync_join_needs_empty_ledger")
	})
})

describe("join resumes", () => {
	test(
		"a join cut off at its first pull is finished by the next run, with the same device and export",
		async () => {
			const built = builtLedger()
			built.store.close()
			const before = exportOf(built.home)
			must(
				await initSync({
					...ambientOf(built.home, client),
					relayOrigin: relay.origin,
					token: null,
					password: PASSWORD,
				}),
			)
			const second = freshHome()
			const cutOff: RelayClient = { ...client, pull: async () => UNREACHABLE }
			const first = await joinSync({
				...ambientOf(second, cutOff),
				relayOrigin: relay.origin,
				token: null,
				secret: { password: PASSWORD },
			})
			expect(codeOf(first)).toBe("sync_relay_unreachable")
			const written = keysOf(second)
			// The keys file is written before the pull, and nothing else is until the pull commits.
			expect(syncStatus(second, ambientOf(second, client).db)).toEqual({
				setUp: false,
				missing: ["sync state"],
			})
			const done = must(
				await joinSync({
					...ambientOf(second, client),
					relayOrigin: relay.origin,
					token: null,
					secret: { password: PASSWORD },
				}),
			)
			expect(done.deviceId).toBe(written.deviceId)
			expect(exportOf(second)).toBe(before)
		},
		TIMEOUT_MS,
	)
})
