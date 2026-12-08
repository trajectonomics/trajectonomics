import { currentKeyOf, type LogState, type Role } from "@trajectonomics/sync-core"

/** The role an account holds at a log's head, or `undefined` for a non-member (ADR 0004, decision 1). */
export function roleIn(state: LogState, accountId: string): Role | undefined {
	return state.members.find((member) => member.account_id === accountId)?.role
}

/** The owner, admins and writers may write records. */
export function writes(role: Role | undefined): boolean {
	return role === "owner" || role === "admin" || role === "writer"
}

/** The owner and admins may administer a space, which includes a restore (ADR 0004, decision 1). */
export function administers(role: Role | undefined): boolean {
	return role === "owner" || role === "admin"
}

export { currentKeyOf }
