/**
 * The value guards and the role list the Sync panel's pure modules share. A relay answer is read
 * as `unknown` and narrowed here, so nothing downstream trusts a shape it did not check.
 */

/** The five roles a space gives a member, owner first (sync ADR 0004, decision 1). */
export const SYNC_ROLES = ["owner", "admin", "writer", "reader", "emergency"] as const
export type SyncRole = (typeof SYNC_ROLES)[number]

export function isRole(value: unknown): value is SyncRole {
	return typeof value === "string" && (SYNC_ROLES as readonly string[]).includes(value)
}

/** A space id is 16 bytes, lowercase hex (sync-core's `SPACE_ID_BYTES`). */
export function isSpaceId(value: unknown): value is string {
	return typeof value === "string" && /^[0-9a-f]{32}$/.test(value)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
