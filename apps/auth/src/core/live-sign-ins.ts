/**
 * A Live Sign-in is one refresh-token family that can still refresh (ADR 0008 §1). Better Auth
 * copies a refresh row's `authorizationCodeId` to the row that replaces it, so every row one
 * authorization code started shares that id; the chain is live when its one unrevoked head has not
 * expired and the user's consent for the client is still inside the grant's absolute lifetime.
 *
 * Pure: rows, the consent's approval time and "now" arrive as arguments. The adapter read that
 * fills `heads` belongs to the endpoint.
 */
import { grantLifetimeRejection } from "./resource-request"

/** One `oauthRefreshToken` row, as the adapter returns it. Only the live-sign-in fields are read. */
export type RefreshTokenRow = {
	readonly id: string
	readonly authorizationCodeId?: string | null
	readonly expiresAt?: unknown
	readonly revoked?: unknown
}

/**
 * The number of distinct chains over the live heads. A rotated and a revoked row are already
 * excluded by the query; this still skips a row whose `revoked` or `expiresAt` cannot be read, so
 * one bad value cannot make a chain count as live. A head without an `authorizationCodeId` is its
 * own chain, keyed by its row id.
 */
export function liveSignIns(input: {
	readonly heads: readonly RefreshTokenRow[]
	readonly approvedAt: Date | null
	readonly now: Date
	readonly lifetimeSeconds: number
}): number {
	if (
		grantLifetimeRejection({
			approvedAt: input.approvedAt,
			now: input.now,
			lifetimeSeconds: input.lifetimeSeconds,
		}) !== null
	) {
		return 0
	}
	const now = input.now.getTime()
	const chains = new Set<string>()
	for (const head of input.heads) {
		if (head.revoked !== null && head.revoked !== undefined) continue
		const expiresAt = instantOf(head.expiresAt)
		if (expiresAt === null || expiresAt <= now) continue
		// An empty id is as unusable as a missing one: it must not merge every such row into one chain.
		chains.add(head.authorizationCodeId ? head.authorizationCodeId : head.id)
	}
	return chains.size
}

/** A stored instant as epoch milliseconds, or null when the value cannot be read. */
function instantOf(value: unknown): number | null {
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime()
	if (typeof value === "number") return Number.isFinite(value) ? value : null
	if (typeof value !== "string") return null
	const parsed = new Date(value)
	return Number.isNaN(parsed.getTime()) ? null : parsed.getTime()
}
