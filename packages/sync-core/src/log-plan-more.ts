import { bodyKeys, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { canReceiveOwnership, isAdministrator, type Role } from "./log-rules"
import {
	type LogState,
	type Member,
	memberOf,
	type Outcome,
	replaceMember,
	vouchedByOwner,
	withLeft,
	withMembers,
} from "./log-state"

/** Remove: the owner removes any member but the owner; an admin removes only a writer or reader (ADR 0004, decision 2). */
export function planRemove(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (!isAdministrator(role)) return "forbidden"
	const target = memberOf(state, bodyText(entry.body, "account_id"))
	if (target === undefined) return "bad-target"
	if (!mayRemove(role, target.role)) return "forbidden"
	const members = state.members.filter((member) => member.account_id !== target.account_id)
	return { state: withMembers(state, members), startsEpoch: true, envelopes: true }
}

function mayRemove(role: Role, target: Role): boolean {
	return role === "owner" ? target !== "owner" : target === "writer" || target === "reader"
}

/** Leave: anyone may leave, except the owner, who must transfer first. The leaver waits for a rotate. */
export function planLeave(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (role === "owner") return "forbidden"
	const members = state.members.filter((member) => member.account_id !== entry.author)
	const next = withLeft(withMembers(state, members), entry.author)
	return { state: next, startsEpoch: false, envelopes: false }
}

/** Rotate: an owner or admin starts a new epoch. */
export function planRotate(state: LogState, _entry: LogEntry, role: Role): Outcome {
	if (!isAdministrator(role)) return "forbidden"
	return { state, startsEpoch: true, envelopes: true }
}

/** Key-change: replaces a member's public keys, without a new epoch (ADR 0004, decisions 2 and 9). */
export function planKeyChange(state: LogState, entry: LogEntry, role: Role): Outcome {
	const target = memberOf(state, bodyText(entry.body, "account_id"))
	if (target === undefined) return "bad-target"
	if (!mayChangeKeys(entry.author, role, target)) return "forbidden"
	const moved: Member = { ...target, public_keys: bodyKeys(entry.body), vouchedBy: entry.author }
	return {
		state: withMembers(state, replaceMember(state.members, moved)),
		startsEpoch: false,
		envelopes: true,
	}
}

/**
 * The owner changes any other member's keys, and an admin changes only a writer's or reader's. Nobody
 * changes their own keys but the owner, who signs with the old key (ADR 0004, decision 9).
 */
function mayChangeKeys(author: string, role: Role, target: Member): boolean {
	if (target.account_id === author) return role === "owner"
	if (role === "owner") return true
	return role === "admin" && (target.role === "writer" || target.role === "reader")
}

/** Transfer: the owner hands ownership to an admin, writer or reader, who becomes owner; the old owner becomes an admin. */
export function planTransfer(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (role !== "owner") return "forbidden"
	const accountId = bodyText(entry.body, "account_id")
	const target = memberOf(state, accountId)
	if (accountId === state.owner || target === undefined || !canReceiveOwnership(target.role)) {
		return "bad-target"
	}
	if (!vouchedByOwner(state, target)) return "forbidden"
	const members = state.members.map((member): Member => {
		if (member.account_id === state.owner) return { ...member, role: "admin" }
		if (member.account_id === accountId) return { ...member, role: "owner" }
		return member
	})
	const next = { ...withMembers(state, members), owner: accountId }
	return { state: next, startsEpoch: false, envelopes: false }
}
