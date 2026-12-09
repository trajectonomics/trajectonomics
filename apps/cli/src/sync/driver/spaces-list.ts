import { type AppError, isAppError } from "../../errors"
import { listSpaces, readDevice, readSpace, type SpaceKind, type SpaceState } from "../store/tables"
import type { StoredRecord } from "../store/tables-records"
import { loadSpace } from "./load"
import { textField } from "./record-values"
import { depsOf, type Session } from "./session"
import { liveRecord } from "./shared"
import { personalSpaceOf } from "./spaces"
import { type Waiting, waitingFor } from "./spaces-waiting"
import { joinedRecord } from "./trust"

/** One space this device holds, as `sync spaces` lists it (ADR 0010, decisions 6 and 7). */
export type SpaceRow = {
	readonly spaceId: string
	readonly kind: SpaceKind | null
	readonly name: string | null
	readonly role: string | null
	readonly members: number
	readonly ledger: boolean
	readonly waiting: Waiting | null
}

/** Where the ledger and the personal space are, so each row says which it is (ADR 0010, decision 7). */
type Places = { readonly ledger: string | null; readonly personal: string | null }

/** Every space this device holds, read from its own tables: no request goes to the relay (ADR 0010, decision 6). */
export async function spacesOf(session: Session): Promise<SpaceRow[] | AppError> {
	const places: Places = {
		ledger: readDevice(session.db)?.ledgerSpace ?? null,
		personal: personalSpaceOf(session.db),
	}
	const rows: SpaceRow[] = []
	for (const spaceId of listSpaces(session.db)) {
		const stored = readSpace(session.db, spaceId)
		if (stored === null) continue
		const row = await rowOf(session, stored, places)
		if (isAppError(row)) return row
		rows.push(row)
	}
	return rows
}

/** One space's row: its kind and name, this account's role, its member count, and whether it is the ledger or awaits this account. */
async function rowOf(
	session: Session,
	stored: SpaceState,
	places: Places,
): Promise<SpaceRow | AppError> {
	const { db, keys } = session
	const loaded = await loadSpace(db, stored.spaceId, keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const named = liveRecord(db, stored.spaceId, "sync.space", "space")
	const joined = joinedRecord(db, stored.spaceId)
	const members = loaded.state.logState.members
	const mine = members.find((member) => member.account_id === keys.accountId)
	return {
		spaceId: stored.spaceId,
		kind: kindOf(stored, named, joined, places.personal),
		name: textField(named, "name"),
		role: mine?.role ?? null,
		members: members.length,
		ledger: places.ledger === stored.spaceId,
		waiting:
			joined === undefined
				? waitingFor(db, stored.spaceId, named, mine, loaded.state.logState)
				: null,
	}
}

/** A row's kind: personal for the personal space, the stored kind once confirmed, else the kind the space's own record gives. */
function kindOf(
	stored: SpaceState,
	named: StoredRecord | undefined,
	joined: StoredRecord | undefined,
	personal: string | null,
): SpaceKind | null {
	if (stored.spaceId === personal) return "personal"
	return joined === undefined ? kindOfRecord(named) : stored.kind
}

function kindOfRecord(named: StoredRecord | undefined): SpaceKind | null {
	const kind = textField(named, "kind")
	return kind === "household" || kind === "summary" ? kind : null
}
