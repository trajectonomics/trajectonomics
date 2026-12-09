import type { Database } from "bun:sqlite"
import {
	entryHash,
	equalBytes,
	fromBase64url,
	type JsonValue,
	type LogEntry,
} from "@trajectonomics/sync-core"
import type { KeysFile } from "../keys/keys-file"
import { readDevice, readSpace, writeDevice, writeSpace } from "../store/tables"
import { readLog } from "../store/tables-queue"
import { fieldOf } from "./record-values"
import { liveRecord } from "./shared"
import { personalSpaceOf } from "./spaces"
import { type Me, meOf } from "./trust"

/**
 * Moves the ledger to another space (ADR-0010, decision 7), in one transaction. `copy` takes the records of the ledger's
 * space into the new one, as they are with the same clocks and applied values, marked dirty so the next push sends them
 * (creating a household, or a second device following one). Without `copy` the new space starts empty: a join with an empty
 * ledger takes the household's records only (ADR-0010, decision 7). `sync.*` records never move. The new space's cursor
 * starts over, so its first pull reads it whole, and `sync_device` names it as the ledger's space last. Its pending
 * changes go with the cursor: the re-pull feeds them again, and keeping them would duplicate a waiting change's seq.
 */
export function moveLedger(
	db: Database,
	from: string,
	to: string,
	options: { readonly copy: boolean },
): void {
	db.transaction(() => {
		if (options.copy) {
			db.run(
				`INSERT OR IGNORE INTO sync_record (space_id, type, id, fields, applied, dirty, review)
				SELECT ?1, type, id, fields, applied, 1, review FROM sync_record
				WHERE space_id = ?2 AND type NOT LIKE 'sync.%'`,
				[to, from],
			)
		}
		db.run("DELETE FROM sync_pending WHERE space_id = ?1", [to])
		const target = readSpace(db, to)
		if (target === null) throw new Error("moveLedger: the new ledger space holds no sync state")
		writeSpace(db, { ...target, meta: { ...target.meta, highestSeq: 0, firstPull: true } })
		const device = readDevice(db)
		if (device === null) throw new Error("moveLedger: sync is not turned on for this ledger")
		writeDevice(db, { ...device, ledgerSpace: to })
	})()
}

/**
 * A device that finds a new `sync.ledger` in its personal space switches to that space, but only once the space's log
 * checks out: its first entry hashes to the pointer's genesis, and it holds this account's `add`, or founded it (ADR-0010,
 * decision 7). A pointer whose space this device does not hold yet waits, and so does an unverified one. A pointer that
 * names the current ledger is nothing to do.
 */
export function followLedgerPointer(db: Database, keys: KeysFile): void {
	const personal = personalSpaceOf(db)
	const device = readDevice(db)
	if (personal === null || device === null) return
	const pointer = liveRecord(db, personal, "sync.ledger", "ledger")
	const spaceId = fieldOf(pointer, "space_id")
	const genesis = fieldOf(pointer, "genesis")
	if (typeof spaceId !== "string" || typeof genesis !== "string") return
	if (spaceId === device.ledgerSpace || readSpace(db, spaceId) === null) return
	if (!verifiedPointer(db, spaceId, genesis, meOf(keys))) return
	moveLedger(db, device.ledgerSpace, spaceId, { copy: true })
}

/** Whether the stored log of a space is the one a pointer names, and holds this account's place in it (ADR-0010, decision 7). */
function verifiedPointer(db: Database, spaceId: string, genesis: string, me: Me): boolean {
	const expected = fromBase64url(genesis)
	const entries = readLog(db, spaceId).map((row) => JSON.parse(row.entry) as LogEntry)
	const first = entries[0]
	if (expected === undefined || first === undefined || first.kind !== "genesis") return false
	if (!equalBytes(entryHash(first), expected)) return false
	if (first.author === me.accountId) return true
	return entries.some(
		(entry) =>
			entry.kind === "add" &&
			entry.body["account_id"] === me.accountId &&
			hasKeys(entry.body["public_keys"], me),
	)
}

function hasKeys(value: JsonValue | undefined, me: Me): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	return value["x25519"] === me.x25519 && value["ed25519"] === me.ed25519
}
