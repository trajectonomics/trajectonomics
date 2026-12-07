import { type LogState, type Member, ROLES, type Role } from "@trajectonomics/sync-core"

/** The role rules of ADR 0004, decision 1, which sync-core keeps private. Its own log checks decide the rest. */
const RANK: Record<Role, number> = { owner: 3, admin: 2, writer: 1, reader: 0, emergency: -1 }

export const memberOf = (state: LogState, accountId: string): Member | undefined =>
	state.members.find((member) => member.account_id === accountId)

export const canAdminister = (role: Role): boolean => role === "owner" || role === "admin"

export const canWrite = (role: Role): boolean => canAdminister(role) || role === "writer"

export const isRole = (value: unknown): value is Role =>
	typeof value === "string" && (ROLES as readonly string[]).includes(value)

/** True when a change of role takes a right away (ADR 0004, decision 2): a move down the order, or any move to or from `emergency`. */
export function takesRightAway(from: Role, to: Role): boolean {
	if (from === to) return false
	if (from === "emergency" || to === "emergency") return true
	return RANK[to] < RANK[from]
}
