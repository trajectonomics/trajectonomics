/**
 * What each kind of membership entry does to a space's members (sync ADR 0004, decision 2). The
 * relay checked every entry's author, signature and role when it accepted the entry, so a step
 * checks only that the entry names a member the step can change. A step that refuses is how a
 * malformed log shows up: the panel then says the members cannot be read, instead of guessing.
 */
import { isRole, type SyncRole } from "./sync-values"

/** The membership kinds, with `rotate` and `key-change`, which change keys and never who is in a space. */
const KINDS = [
	"genesis",
	"add",
	"set-role",
	"remove",
	"leave",
	"rotate",
	"key-change",
	"transfer",
] as const
export type Kind = (typeof KINDS)[number]

export function isKind(value: unknown): value is Kind {
	return typeof value === "string" && (KINDS as readonly string[]).includes(value)
}

/** One log entry, with only the fields the replay reads. Its keys, envelopes and signature stay unread. */
export type Entry = {
	readonly n: number
	readonly space_id: string
	readonly kind: Kind
	readonly author: string
	readonly body: Readonly<Record<string, unknown>>
}

/** The members so far, by account id. */
export type Members = Map<string, SyncRole>

/** One kind's effect on the members: false when the entry does not fit the members before it. */
type Step = (members: Members, entry: Entry) => boolean

/** The account an entry names in its body, when it names one. */
function targetOf(entry: Entry): string | undefined {
	const target = entry.body["account_id"]
	return typeof target === "string" && target !== "" ? target : undefined
}

/** The role an entry grants: any role but the owner, which only a genesis or a transfer gives. */
function grantOf(entry: Entry): SyncRole | undefined {
	const role = entry.body["role"]
	return isRole(role) && role !== "owner" ? role : undefined
}

/** A member who is in the space and is not its owner, the only kind of member a change may name. */
function isMovable(members: Members, accountId: string): boolean {
	const role = members.get(accountId)
	return role !== undefined && role !== "owner"
}

function ownerOf(members: Members): string | undefined {
	for (const [accountId, role] of members) {
		if (role === "owner") return accountId
	}
	return undefined
}

/** A transfer hands ownership to an admin, writer or reader (sync ADR 0004, decision 2). */
function canReceiveOwnership(role: SyncRole | undefined): boolean {
	return role === "admin" || role === "writer" || role === "reader"
}

export const STEPS: Readonly<Record<Kind, Step>> = {
	genesis: (members, entry) => {
		const owner = targetOf(entry)
		if (owner === undefined || owner !== entry.author) return false
		members.set(owner, "owner")
		return true
	},
	add: (members, entry) => {
		const target = targetOf(entry)
		const role = grantOf(entry)
		if (target === undefined || role === undefined || members.has(target)) return false
		members.set(target, role)
		return true
	},
	"set-role": (members, entry) => {
		const target = targetOf(entry)
		const role = grantOf(entry)
		if (target === undefined || role === undefined || !isMovable(members, target)) return false
		members.set(target, role)
		return true
	},
	remove: (members, entry) => {
		const target = targetOf(entry)
		if (target === undefined || !isMovable(members, target)) return false
		members.delete(target)
		return true
	},
	leave: (members, entry) => {
		if (!isMovable(members, entry.author)) return false
		members.delete(entry.author)
		return true
	},
	rotate: () => true,
	"key-change": (members, entry) => {
		const target = targetOf(entry)
		return target !== undefined && members.has(target)
	},
	transfer: (members, entry) => {
		const target = targetOf(entry)
		const owner = ownerOf(members)
		const role = target === undefined ? undefined : members.get(target)
		if (target === undefined || owner === undefined || !canReceiveOwnership(role)) return false
		members.set(owner, "admin")
		members.set(target, "owner")
		return true
	},
}
