import { makeAccountRootKey, makeIdentity, toHex } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { ledgerHome, mustOpen, steppingClock } from "../../store/testing"
import type { KeysFile } from "../keys/keys-file"
import { writeKeys } from "../keys/keys-io"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import type { RelayClient } from "../relay/client"
import { signedTestBundle } from "../relay/test-bundle"
import { startGenesis } from "./init-genesis"
import type { Session } from "./session"
import { wireOf } from "./wire"

/** A loopback origin no relay listens on: a request to it is `sync_relay_unreachable`. */
export const NO_RELAY: string = "http://127.0.0.1:9"

/** The generation the answering relay reports on every reply. */
export const GENERATION: string = "ab".repeat(16)

/**
 * Keys for a device, made locally: no password wrap, no relay, no Argon2. The space, its genesis and the
 * genesis envelope are real, so the device's engine opens its epoch with them.
 */
export async function makeKeys(accountId: string, origin: string = NO_RELAY): Promise<KeysFile> {
	const identity = makeIdentity(cryptoRandom)
	const space = await newPersonalSpace({ accountId, identity, random: cryptoRandom })
	return {
		format: 1,
		relay: origin,
		token: null,
		accountId,
		spaceId: space.spaceId,
		deviceId: toHex(cryptoRandom(8)),
		ark: toHex(makeAccountRootKey(cryptoRandom)),
		x25519Private: toHex(identity.x25519Private),
		ed25519Seed: toHex(identity.ed25519Seed),
		bundle: signedTestBundle(accountId),
		genesis: space.genesis,
		genesisEnvelopes: space.envelopes.map((envelope) => wireOf(envelope)),
		pendingRecoveryKey: null,
		keyStore: "file",
	}
}

/**
 * A session on a ledger home, over the Store's own connection (cli ADR-0095 §3), so foreign keys and the busy
 * timeout are the ones the commands use. The relay and the clock are the caller's.
 */
export function sessionOn(
	home: string,
	keys: KeysFile,
	relay: RelayClient,
	nowMs: () => number,
): Session {
	return {
		home,
		db: mustOpen(home, steppingClock()).database,
		keys,
		relay,
		now: nowMs,
		random: cryptoRandom,
		deletedSpaces: new Set(),
	}
}

/**
 * A new ledger home, opened once through the Store so its schema (and the sync tables) is current: the
 * command layer always opens the Store before any sync leaf, and the driver relies on that.
 */
export function freshHome(): string {
	const home = ledgerHome()
	mustOpen(home, steppingClock()).close()
	return home
}

/**
 * A device set up locally: its keys file written, its genesis made (ADR-0095 §2, init step 6) and its sync
 * state saved. It is the state a finished `init` leaves, with nothing pushed. Returns the session on it.
 */
export async function setUpLocal(
	relay: RelayClient,
	nowMs: () => number = () => Date.parse("2026-01-02T00:00:00.000Z"),
): Promise<Session | AppError> {
	const home = freshHome()
	const keys = await makeKeys("local")
	const written = writeKeys(home, keys)
	if (written !== undefined) return written
	const session = sessionOn(home, keys, relay, nowMs)
	const started = await startGenesis(session, GENERATION)
	return started ?? session
}

/** Adds an account to the ledger at `home` through the Store, on a connection of its own, as another `traj` would. */
export function otherWriterAddsAccount(home: string, name: string): void {
	const store = mustOpen(home, steppingClock("2026-01-03T00:00:00.000Z"))
	const added = store.createAccount({ name, type: "asset", currency: "THB" })
	store.close()
	if (isAppError(added)) throw new Error(JSON.stringify(added.body))
}
