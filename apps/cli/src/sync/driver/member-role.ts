import { checkDraft, memberOf, type Role } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readSpace, syncEnabled } from "../store/tables"
import { loadSpace } from "./load"
import { appendEntry, entryRefusal } from "./member-entry"
import { pushLeaf } from "./push"
import { depsOf, type Session } from "./session"

/** The roles `sync set-role` may grant (ADR 0004, decision 2): never `owner`, and not `emergency` yet. */
export type SettableRole = Extract<Role, "admin" | "writer" | "reader">

/** What `sync set-role` did: the member's old and new roles, the entry it posted, and any re-sign it owed. */
export type RoleChanged = {
	readonly spaceId: string
	readonly accountId: string
	readonly from: string
	readonly to: SettableRole
	readonly n: number
	readonly newEpoch: boolean
	readonly resign: {
		readonly entry: number
		readonly resigned: number
		readonly skipped: number
		readonly unreadable: number
	} | null
}

/**
 * Changes a member's role in a space (cli ADR-0095 §11a): refuses in order not-set-up, no such space, the personal
 * space, itself, no such member, the same role, a promotion to admin the owner has not vouched for, and any refusal
 * the log's own rule gives; then pushes, posts the `set-role`, and pushes again so any re-sign it owes (a demotion
 * that takes writing away) runs as a duty in the same command.
 */
export async function setRoleMember(
	session: Session,
	input: { readonly spaceId: string; readonly accountId: string; readonly role: SettableRole },
): Promise<RoleChanged | AppError> {
	const checked = await preflight(session, input.spaceId, input.accountId, input.role)
	if (isAppError(checked)) return checked
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const appended = await appendEntry(session, input.spaceId, "set-role", {
		account_id: input.accountId,
		role: input.role,
	})
	if (isAppError(appended)) return appended
	const again = await pushLeaf(session)
	if (isAppError(again)) return again
	const duty = again.duties.resigned.find(
		(candidate) => candidate.spaceId === input.spaceId && candidate.entry === appended.n,
	)
	const resign =
		appended.targets.length === 0
			? null
			: duty
				? {
						entry: duty.entry,
						resigned: duty.resigned,
						skipped: duty.skipped,
						unreadable: duty.unreadable,
					}
				: { entry: appended.n, resigned: 0, skipped: 0, unreadable: 0 }
	return {
		spaceId: input.spaceId,
		accountId: input.accountId,
		from: checked.from,
		to: input.role,
		n: appended.n,
		newEpoch: appended.startsEpoch,
		resign,
	}
}

async function preflight(
	session: Session,
	spaceId: string,
	accountId: string,
	role: SettableRole,
): Promise<{ readonly from: string } | AppError> {
	if (!syncEnabled(session.db)) return fail("sync_not_set_up")
	const row = readSpace(session.db, spaceId)
	if (row === null) return fail("sync_no_such_space")
	if (row.kind === "personal") return fail("sync_personal_space")
	if (accountId === session.keys.accountId) {
		return fail("invalid_input", { path: "member", message: "cannot change your own role" })
	}
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const logState = loaded.state.logState
	const member = memberOf(logState, accountId)
	if (member === undefined) return fail("sync_no_such_member")
	if (member.role === role) {
		return fail("invalid_input", { path: "role", message: "that member already has that role" })
	}
	if (role === "admin" && member.vouchedBy !== logState.owner) {
		return fail("sync_keys_not_vouched")
	}
	const draft = checkDraft(logState, {
		author: session.keys.accountId,
		kind: "set-role",
		body: { account_id: accountId, role },
	})
	if (!draft.ok) return entryRefusal(draft.problem, "set-role")
	return { from: member.role }
}
