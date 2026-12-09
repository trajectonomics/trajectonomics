import type { Database } from "bun:sqlite"
import type { LogState } from "@trajectonomics/sync-core"
import { readJoin } from "../store/joins"
import type { StoredRecord } from "../store/tables-records"
import { textField } from "./record-values"
import { codeOfKeys } from "./safety-code"
import { liveRecord } from "./shared"

/** Someone this device asked to join, who waits on this account to confirm it (ADR 0010, decision 2). */
export type Waiting = {
	readonly name: string | null
	readonly inviterName: string | null
	readonly inviterSafetyCode: string | null
	readonly role: string
}

/** One member of a space's replayed log. */
type Member = LogState["members"][number]

/** The details of a space this device asked to join: its name, the inviter's name and safety code, and this account's role (ADR 0010, decision 2). */
export function waitingFor(
	db: Database,
	spaceId: string,
	named: StoredRecord | undefined,
	mine: Member | undefined,
	state: LogState,
): Waiting | null {
	const join = readJoin(db, spaceId)
	if (join === null || mine === undefined) return null
	const card = liveRecord(db, spaceId, "sync.card", join.inviter)
	const inviterKeys = state.members.find(
		(member) => member.account_id === join.inviter,
	)?.public_keys
	return {
		name: textField(named, "name"),
		inviterName: textField(card, "name"),
		inviterSafetyCode: inviterKeys === undefined ? null : codeOfKeys(inviterKeys),
		role: mine.role,
	}
}
