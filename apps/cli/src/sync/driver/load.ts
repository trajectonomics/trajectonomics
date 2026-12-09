import type { Database } from "bun:sqlite"
import { ed25519PublicKey, fromHex, toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { type Deps, type EngineSecrets, type EngineState, startFromSnapshot, step } from "../engine"
import type { KeysFile } from "../keys/keys-file"
import { keyOf } from "../store/mapping"
import { readDevice, readSpace } from "../store/tables"
import { readEnvelopes } from "../store/tables-queue"
import type { StoredRecord } from "../store/tables-records"
import { ledgerSpaceOf, spacesToSync } from "./spaces"
import { readStored } from "./tables-read"

/** The engine of one space as its tables describe it, with the records as stored (to diff on write) and the log rows it has. */
export type Loaded = {
	readonly state: EngineState
	readonly stored: ReadonlyMap<string, StoredRecord>
	readonly logCount: number
	/** The rev of the space's sync state these tables held when they were read (ADR-0095 §5). */
	readonly rev: number
	/** Whether this is the ledger's own space, whose records map to the ledger's rows (ADR-0010, decision 7). */
	readonly ledger: boolean
}

/** The Ed25519 public key of the identity's seed, in hex: the anchor the account's bundles are trusted under. */
export function trustedKeyOf(keys: KeysFile): string {
	return toHex(ed25519PublicKey(fromHex(keys.ed25519Seed)))
}

/** The secrets a device reads on each run: its identity key, its signer and the anchor of its bundles (ADR-0095 §3). */
export function secretsOf(keys: KeysFile): EngineSecrets {
	return {
		x25519: keys.x25519Private,
		signer: { accountId: keys.accountId, ed25519Seed: keys.ed25519Seed },
		keys: [],
		bundle: { accountId: keys.accountId, trustedSigningKey: trustedKeyOf(keys) },
	}
}

/**
 * The engine of one space whose sync state is set up: its snapshot from the tables, its keys opened from the space's stored
 * envelopes through the engine (the driver never decrypts one itself). A space with no `sync_state` row, or a ledger with no
 * `sync_device` row, is not set up.
 */
export async function loadSpace(
	db: Database,
	spaceId: string,
	keys: KeysFile,
	deps: Deps,
): Promise<Loaded | AppError> {
	const device = readDevice(db)
	const row = readSpace(db, spaceId)
	if (device === null || row === null) return fail("sync_not_set_up")
	const stored = readStored(db, device, row)
	let state: EngineState
	try {
		state = startFromSnapshot(stored.snapshot, secretsOf(keys))
	} catch {
		return fail("sync_keys_corrupt")
	}
	// A deleted space's engine warns on every relay input and needs no keys, so its stored envelopes are not opened.
	if (!state.deleted) {
		for (const [epoch, sealed] of readEnvelopes(db, spaceId)) {
			const [next, out] = await step(state, { relay: "envelope", epoch, envelope: sealed }, deps)
			if (out.verdicts.length !== 1 || out.verdicts[0]?.verdict !== "applied") {
				return fail("sync_keys_corrupt")
			}
			state = next
		}
	}
	const byKey = new Map(stored.records.map((record) => [keyOf(record.type, record.id), record]))
	return {
		state,
		stored: byKey,
		logCount: stored.logCount,
		rev: row.meta.rev,
		ledger: device.ledgerSpace === spaceId,
	}
}

/** The engine of the ledger's own space (see `loadSpace`): what a write that works on the ledger's rows loads. */
export async function loadEngine(
	db: Database,
	keys: KeysFile,
	deps: Deps,
): Promise<Loaded | AppError> {
	const ledger = ledgerSpaceOf(db)
	if (ledger === null) return fail("sync_not_set_up")
	return loadSpace(db, ledger, keys, deps)
}

/** The engine of every space a sync run works through, one after another (see `spacesToSync`). */
export async function loadSpaces(
	db: Database,
	keys: KeysFile,
	deps: Deps,
): Promise<Loaded[] | AppError> {
	const spaces = spacesToSync(db)
	if (spaces.length === 0) return fail("sync_not_set_up")
	const loaded: Loaded[] = []
	for (const spaceId of spaces) {
		const one = await loadSpace(db, spaceId, keys, deps)
		if (isAppError(one)) return one
		loaded.push(one)
	}
	return loaded
}
