import type { Database } from "bun:sqlite"
import type { InviteRole, LogEntry, LogState } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readSpace } from "../store/tables"
import type { InviteInput } from "./invite-create"
import { loadSpace } from "./load"
import { depsOf, type Session } from "./session"
import { personalSpaceOf } from "./spaces"

/** Where an invite points and what it may grant: the personal space it is recorded in, its role and history, and the genesis entry (ADR 0010, decision 4). */
export type InviteScope = {
	readonly personal: string
	readonly role: InviteRole
	readonly history: "all" | "from-now"
	readonly genesis: LogEntry
}

/**
 * The scope of an invite to a space this account may invite into (ADR 0004, decision 2; ADR 0010, decisions 4 and 6). A
 * personal space is never invited to, and only an owner or an admin may invite. The terms are refused when only an owner may
 * grant them, or when this device lacks a key the whole history needs.
 */
export async function scopeOf(
	session: Session,
	input: InviteInput,
): Promise<InviteScope | AppError> {
	const target = invitableOf(session.db, input.spaceId)
	if (isAppError(target)) return target
	const loaded = await loadSpace(session.db, input.spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return fail("sync_space_deleted")
	const state = loaded.state.logState
	if (!managerOf(state, session.keys.accountId)) return fail("sync_not_allowed")
	const genesis = loaded.state.entries[0]
	if (genesis === undefined) return fail("sync_no_such_space")
	const role = input.role ?? defaultRole(target.kind)
	const holdsAll = allEpochsHeld(loaded.state.keys, state.epoch)
	const history = input.history ?? (holdsAll ? "all" : "from-now")
	const refused = termsRefusal(state.owner === session.keys.accountId, role, history, holdsAll)
	if (refused !== undefined) return refused
	return { personal: target.personal, role, history, genesis }
}

/** Whether an account may manage a space's invites: it owns the space, or holds the admin role (ADR 0004, decision 2). */
export function managerOf(state: LogState, accountId: string): boolean {
	if (state.owner === accountId) return true
	return state.members.some((member) => member.account_id === accountId && member.role === "admin")
}

/** Whether this device holds the keys of every epoch the space has reached, so an invite can offer its whole history (ADR 0010, decision 6). */
export function allEpochsHeld(keys: ReadonlyMap<number, unknown>, epoch: number): boolean {
	for (let index = 1; index <= epoch; index++) {
		if (!keys.has(index)) return false
	}
	return true
}

/** The invited space's kind, and the personal space its invite is recorded in: a personal space is never invited to (ADR 0010, decision 6). */
function invitableOf(
	db: Database,
	spaceId: string,
): { readonly kind: "household" | "summary"; readonly personal: string } | AppError {
	const kind = readSpace(db, spaceId)?.kind
	if (kind === undefined) return fail("sync_no_such_space")
	const personal = personalSpaceOf(db)
	if (kind === "personal" || personal === null) return fail("sync_not_allowed")
	return { kind, personal }
}

/** The role an invite grants when it names none: a writer of a household, a reader of a summary (ADR 0010, decision 6). */
function defaultRole(kind: "household" | "summary"): InviteRole {
	return kind === "household" ? "writer" : "reader"
}

/** The refusals only an owner's invite may pass: an admin role, and a history this device does not hold every key for. */
function termsRefusal(
	owner: boolean,
	role: InviteRole,
	history: "all" | "from-now",
	holdsAll: boolean,
): AppError | undefined {
	if (role === "admin" && !owner) return fail("sync_not_allowed")
	if (history === "all" && !holdsAll) return fail("sync_not_allowed")
	return undefined
}
