import { type AppError, fail, isAppError } from "../../errors"
import { readSpace } from "../store/tables"
import { loadSpace } from "./load"
import { textField } from "./record-values"
import { codeOfKeys } from "./safety-code"
import { depsOf, type Session } from "./session"
import { liveRecord } from "./shared"

/** One member of a space, as `sync members` lists it (ADR 0004, decision 2). */
export type MemberRow = {
	readonly accountId: string
	readonly role: string
	readonly name: string | null
	readonly safetyCode: string
	readonly you: boolean
}

/** The members of one space, with the names their cards give and the safety codes to compare (ADR 0004, decision 5). */
export async function membersOf(
	session: Session,
	spaceId: string,
): Promise<MemberRow[] | AppError> {
	const { db, keys } = session
	if (readSpace(db, spaceId) === null) return fail("sync_no_such_space")
	const loaded = await loadSpace(db, spaceId, keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	return loaded.state.logState.members.map((member) => ({
		accountId: member.account_id,
		role: member.role,
		name: textField(liveRecord(db, spaceId, "sync.card", member.account_id), "name"),
		safetyCode: codeOfKeys(member.public_keys),
		you: member.account_id === keys.accountId,
	}))
}
