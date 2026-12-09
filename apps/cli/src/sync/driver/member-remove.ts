import { memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readSpace, syncEnabled } from "../store/tables"
import { loadSpace } from "./load"
import { appendEntry } from "./member-entry"
import { dryRun, type RemoveDryRun } from "./member-remove-dry"
import { pushLeaf } from "./push"
import { textField } from "./record-values"
import { depsOf, type Session } from "./session"
import { liveRecord } from "./shared"

export type { RemoveDryRun }

/** What `sync remove` did: the membership entry it posted, and the re-sign that entry owed. */
export type Removed = {
	readonly spaceId: string
	readonly accountId: string
	readonly name: string | null
	readonly n: number
	readonly epoch: number
	readonly resign: {
		readonly entry: number
		readonly resigned: number
		readonly skipped: number
		readonly unreadable: number
	}
}

/** Either answer `sync remove` gives, by whether it ran dry. */
export type RemoveOutcome = Removed | RemoveDryRun

/**
 * Removes a member from a space (cli ADR-0095 §10): refuses in order not-set-up, no such space, the personal
 * space, itself (the caller leaves instead), and no such member; then pushes, posts the `remove`, and pushes
 * again so the re-sign it owes runs as a duty. With `dryRun`, it pulls, scans and classifies what the re-sign
 * would vouch for, and writes nothing.
 */
export async function removeMember(
	session: Session,
	input: { readonly spaceId: string; readonly accountId: string; readonly dryRun?: boolean },
): Promise<RemoveOutcome | AppError> {
	const checked = await preflight(session, input.spaceId, input.accountId)
	if (isAppError(checked)) return checked
	if (input.dryRun === true) return dryRun(session, input.spaceId, input.accountId)
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const appended = await appendEntry(session, input.spaceId, "remove", {
		account_id: input.accountId,
	})
	if (isAppError(appended)) return appended
	const again = await pushLeaf(session)
	if (isAppError(again)) return again
	const duty = again.duties.find(
		(candidate) => candidate.spaceId === input.spaceId && candidate.entry === appended.n,
	)
	return {
		spaceId: input.spaceId,
		accountId: input.accountId,
		name: checked.name,
		n: appended.n,
		epoch: appended.epoch,
		resign: duty
			? {
					entry: duty.entry,
					resigned: duty.resigned,
					skipped: duty.skipped,
					unreadable: duty.unreadable,
				}
			: { entry: appended.n, resigned: 0, skipped: 0, unreadable: 0 },
	}
}

async function preflight(
	session: Session,
	spaceId: string,
	accountId: string,
): Promise<{ readonly name: string | null } | AppError> {
	if (!syncEnabled(session.db)) return fail("sync_not_set_up")
	const row = readSpace(session.db, spaceId)
	if (row === null) return fail("sync_no_such_space")
	if (row.kind === "personal") return fail("sync_personal_space")
	if (accountId === session.keys.accountId) {
		return fail("invalid_input", { path: "member", message: "use sync leave" })
	}
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (memberOf(loaded.state.logState, accountId) === undefined) return fail("sync_no_such_member")
	return { name: textField(liveRecord(session.db, spaceId, "sync.card", accountId), "name") }
}
