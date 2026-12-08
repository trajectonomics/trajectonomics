import type { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"
import {
	GENESIS_PREV_HASH,
	type Identity,
	type LogEntry,
	makeIdentity,
	signEntry,
	toHex,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { publicKeysOf } from "../keys/account-keys"
import type { KeysFile } from "../keys/keys-file"
import { readKeys, writeKeys } from "../keys/keys-io"
import { cryptoRandom } from "../random"
import { syncEnabled } from "../store/tables"
import { offeredSpace, VICTIM, VICTIM_PASSWORD, victimKeys } from "./founder-testing"
import { joinSync } from "./join"
import { ambientOf, exportOf } from "./relay-testing"
import { freshHome, NO_RELAY } from "./session-testing"

/** Argon2 wraps and unwraps the victim's keys, so each of these tests takes several seconds. */
const TIMEOUT_MS = 120_000

/** The code of a failed call, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** A genesis for `spaceId` that names the victim and holds `identity`'s key, signed with that key (ADR-0095 §2). */
function forgedGenesis(spaceId: string, identity: Identity): LogEntry {
	return signEntry({
		entry: {
			space_id: spaceId,
			n: 0,
			prev_hash: GENESIS_PREV_HASH,
			author: VICTIM,
			kind: "genesis",
			body: { account_id: VICTIM, public_keys: publicKeysOf(identity) },
			epoch: 1,
			key_commit: "00".repeat(32),
			envelopes_hash: "00".repeat(32),
		},
		ed25519Seed: identity.ed25519Seed,
	})
}

/** A refused join gives exit 3 and writes nothing: no keys file, no sync state, and the same ledger rows. */
function expectRefusedWithoutWrites(
	home: string,
	db: Database,
	outcome: unknown,
	before: string,
): void {
	expect(codeOf(outcome)).toBe("sync_space_untrusted")
	expect(isAppError(outcome) ? outcome.body.exitCode : undefined).toBe(3)
	expect(readKeys(home)).toBeNull()
	expect(syncEnabled(db)).toBe(false)
	expect(exportOf(home)).toBe(before)
}

describe("a join adopts only a space this account founded", () => {
	test(
		"a space the relay founded under its own account and keys is refused, and nothing is written",
		async () => {
			const home = freshHome()
			const before = exportOf(home)
			const offered = await offeredSpace({
				accountId: "attacker-account",
				identity: makeIdentity(cryptoRandom),
			})
			const ambient = ambientOf(home, offered.relay)
			const outcome = await joinSync({
				...ambient,
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: VICTIM_PASSWORD },
			})
			expectRefusedWithoutWrites(home, ambient.db, outcome, before)
		},
		TIMEOUT_MS,
	)

	test(
		"a genesis that names the victim but holds the attacker's key is refused, and nothing is written",
		async () => {
			const home = freshHome()
			const before = exportOf(home)
			const offered = await offeredSpace({
				accountId: VICTIM,
				identity: makeIdentity(cryptoRandom),
			})
			const ambient = ambientOf(home, offered.relay)
			const outcome = await joinSync({
				...ambient,
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: VICTIM_PASSWORD },
			})
			expectRefusedWithoutWrites(home, ambient.db, outcome, before)
		},
		TIMEOUT_MS,
	)

	test(
		"a resumed join refuses a stored genesis the account did not found, and keeps the keys file",
		async () => {
			const keys = await victimKeys()
			const founded = await offeredSpace({ accountId: VICTIM, identity: keys.identity })
			const home = freshHome()
			const stored: KeysFile = {
				format: 1,
				relay: NO_RELAY,
				token: null,
				accountId: VICTIM,
				spaceId: founded.spaceId,
				deviceId: toHex(cryptoRandom(8)),
				ark: toHex(keys.ark),
				x25519Private: toHex(keys.identity.x25519Private),
				ed25519Seed: toHex(keys.identity.ed25519Seed),
				bundle: keys.bundle,
				genesis: forgedGenesis(founded.spaceId, makeIdentity(cryptoRandom)),
				genesisEnvelopes: [],
				pendingRecoveryKey: null,
				keyStore: "file",
			}
			expect(writeKeys(home, stored)).toBeUndefined()
			const before = readKeys(home)
			const ambient = ambientOf(home, founded.relay)
			const outcome = await joinSync({
				...ambient,
				relayOrigin: NO_RELAY,
				token: null,
				secret: { password: VICTIM_PASSWORD },
			})
			expect(codeOf(outcome)).toBe("sync_space_untrusted")
			expect(readKeys(home)).toEqual(before)
			expect(syncEnabled(ambient.db)).toBe(false)
		},
		TIMEOUT_MS,
	)
})
