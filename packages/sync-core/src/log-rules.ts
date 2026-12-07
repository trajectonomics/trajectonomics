/** The five roles of a space (ADR 0004, decision 1). */
export const ROLES = ["owner", "admin", "writer", "reader", "emergency"] as const
export type Role = (typeof ROLES)[number]

/** The eight kinds of membership entry (ADR 0004, decision 2). */
export const KINDS = [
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

/** The order owner > admin > writer > reader. `emergency` sits outside it. */
const RANK: Record<Role, number> = { owner: 3, admin: 2, writer: 1, reader: 0, emergency: -1 }

/** The owner and admins may administer a space (ADR 0004, decision 1). */
export function isAdministrator(role: Role): boolean {
	return role === "owner" || role === "admin"
}

/** The owner, admins and writers may write records (ADR 0004, decision 1). */
export function canWrite(role: Role): boolean {
	return role === "owner" || role === "admin" || role === "writer"
}

/** Ownership passes only to a current admin, writer or reader (ADR 0004, decision 2). */
export function canReceiveOwnership(role: Role): boolean {
	return role === "admin" || role === "writer" || role === "reader"
}

/** Only the owner grants or takes away an admin or emergency role (ADR 0004, decision 2). */
export function ownerOnly(role: Role): boolean {
	return role === "admin" || role === "emergency"
}

/**
 * True when a change of role takes a right away, which starts a new epoch (ADR 0004, decision 2):
 * any move down the order, and any move to or from `emergency`.
 */
export function takesRightAway(from: Role, to: Role): boolean {
	if (from === to) return false
	if (from === "emergency" || to === "emergency") return true
	return RANK[to] < RANK[from]
}
