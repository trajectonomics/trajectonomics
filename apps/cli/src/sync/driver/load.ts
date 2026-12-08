import type { Database } from "bun:sqlite"
import { ed25519PublicKey, fromHex, toHex } from "@trajectonomics/sync-core"
import { type AppError, fail } from "../../errors"
import { type Deps, type EngineSecrets, type EngineState, startFromSnapshot, step } from "../engine"
import type { KeysFile } from "../keys/keys-file"
import { keyOf } from "../store/mapping"
import { readState, type StoredRecord } from "../store/tables"
import { readEnvelopes } from "../store/tables-queue"
import { readStored } from "./tables-read"

/** The engine as the tables describe it, with the records as stored (to diff on write) and the log rows it has. */
export type Loaded = {
	readonly state: EngineState
	readonly stored: ReadonlyMap<string, StoredRecord>
	readonly logCount: number
	/** The rev of the sync state these tables held when they were read (ADR-0095 §5). */
	readonly rev: number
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
 * The engine of a set-up ledger: its snapshot from the tables, its keys opened from the stored envelopes
 * through the engine (the driver never decrypts one itself). A ledger without `sync_state` is not set up.
 */
export async function loadEngine(
	db: Database,
	keys: KeysFile,
	deps: Deps,
): Promise<Loaded | AppError> {
	const row = readState(db)
	if (row === null) return fail("sync_not_set_up")
	const stored = readStored(db, row)
	let state: EngineState
	try {
		state = startFromSnapshot(stored.snapshot, secretsOf(keys))
	} catch {
		return fail("sync_keys_corrupt")
	}
	for (const [epoch, sealed] of readEnvelopes(db)) {
		const [next, out] = await step(state, { relay: "envelope", epoch, envelope: sealed }, deps)
		if (out.verdicts.length !== 1 || out.verdicts[0]?.verdict !== "applied") {
			return fail("sync_keys_corrupt")
		}
		state = next
	}
	const byKey = new Map(stored.records.map((record) => [keyOf(record.type, record.id), record]))
	return { state, stored: byKey, logCount: stored.logCount, rev: row.meta.rev }
}
