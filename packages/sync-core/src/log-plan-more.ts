import { bodyKeys, bodyText } from "./log-body"
import type { LogEntry } from "./log-entry"
import { isAdministrator, type Role } from "./log-rules"
import {
	type LogState,
	type Member,
	memberOf,
	type Outcome,
	replaceMember,
	withMembers,
} from "./log-state"

/** Remove: an owner or admin removes a member, never the owner, and an admin never removes an admin. */
export function planRemove(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (!isAdministrator(role)) return "forbidden"
	const target = memberOf(state, bodyText(entry.body, "account_id"))
	if (target === undefined) return "bad-target"
	if (target.role === "owner" || (role === "admin" && target.role === "admin")) return "forbidden"
	const members = state.members.filter((member) => member.account_id !== target.account_id)
	return { state: withMembers(state, members), startsEpoch: true, envelopes: true }
}

/** Leave: anyone may leave, except the owner, who must transfer first. */
export function planLeave(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (role === "owner") return "forbidden"
	const members = state.members.filter((member) => member.account_id !== entry.author)
	return { state: withMembers(state, members), startsEpoch: false, envelopes: false }
}

/** Rotate: an owner or admin starts a new epoch. */
export function planRotate(state: LogState, _entry: LogEntry, role: Role): Outcome {
	if (!isAdministrator(role)) return "forbidden"
	return { state, startsEpoch: true, envelopes: true }
}

/** Key-change: an owner or admin replaces a member's public keys, without a new epoch. */
export function planKeyChange(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (!isAdministrator(role)) return "forbidden"
	const target = memberOf(state, bodyText(entry.body, "account_id"))
	if (target === undefined) return "bad-target"
	const moved: Member = { ...target, public_keys: bodyKeys(entry.body) }
	return {
		state: withMembers(state, replaceMember(state.members, moved)),
		startsEpoch: false,
		envelopes: true,
	}
}

/** Transfer: the owner hands ownership to another member, who becomes owner; the old owner becomes an admin. */
export function planTransfer(state: LogState, entry: LogEntry, role: Role): Outcome {
	if (role !== "owner") return "forbidden"
	const accountId = bodyText(entry.body, "account_id")
	if (accountId === state.owner || memberOf(state, accountId) === undefined) return "bad-target"
	const members = state.members.map((member): Member => {
		if (member.account_id === state.owner) return { ...member, role: "admin" }
		if (member.account_id === accountId) return { ...member, role: "owner" }
		return member
	})
	const next = { ...withMembers(state, members), owner: accountId }
	return { state: next, startsEpoch: false, envelopes: false }
}
