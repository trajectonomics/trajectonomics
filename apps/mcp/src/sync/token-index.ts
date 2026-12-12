import { sha256, toHex, utf8 } from "@trajectonomics/sync-core"

/** One issued MCP token row, as the index keeps it. Only the token's SHA-256 hash is ever stored. */
export type IssuedToken = {
	readonly accountId: string
	readonly tokenHash: string
	readonly issuedAt: number
	readonly expiresAt: number
	readonly revokedAt: number | null
	readonly lastUsedAt: number | null
}

/** One issuance fact the account page's Activity log reads: a token was issued, or revoked. */
export type TokenEvent = { readonly kind: "issued" | "revoked"; readonly at: number }

/** What the platform registers when a person issues or revokes their MCP token (auth ADR 0013). */
export type TokenIndex = {
	/** Registers a fresh hash for the account, revoking the one that was active, if any. */
	registerIssued(input: {
		readonly accountId: string
		readonly tokenHash: string
		readonly issuedAt: number
		readonly expiresAt: number
	}): Promise<void>
	/** Revokes the account's active token, if one is live. Answers whether anything was revoked. */
	revokeIssued(accountId: string, at: number): Promise<boolean>
	/** The active row a hash names at `now`, or `undefined`: unknown, revoked and expired all refuse. */
	activeByHash(tokenHash: string, now: number): Promise<IssuedToken | undefined>
	/** Marks a hash used at `at`, for the status the account page shows. */
	touchHash(tokenHash: string, at: number): Promise<void>
	/** Every token the account ever had, newest first, hashes included for the store's own callers. */
	issuedOf(accountId: string): Promise<readonly IssuedToken[]>
	/** The account's issuance events, oldest first. */
	eventsOf(accountId: string): Promise<readonly TokenEvent[]>
}

/** The hash a presented token is looked up by: SHA-256 of its text, as hex. */
export function tokenHashOf(token: string): string {
	return toHex(sha256(utf8(token)))
}

/** How long a last-used mark stands before a call refreshes it, so busy clients do not write per call. */
export const TOUCH_AFTER_MS = 5 * 60 * 1000

/** Whether a live row's last-used mark is stale enough at `now` for this call to refresh it. */
export function needsTouch(row: IssuedToken, now: number): boolean {
	return row.lastUsedAt === null || now - row.lastUsedAt > TOUCH_AFTER_MS
}

/** Whether a row is live at `now`: not revoked, and not past its expiry. */
export function isActiveAt(row: IssuedToken, now: number): boolean {
	return row.revokedAt === null && row.expiresAt > now
}

/** A fresh, active row from a registration. */
export function freshIssued(input: {
	readonly accountId: string
	readonly tokenHash: string
	readonly issuedAt: number
	readonly expiresAt: number
}): IssuedToken {
	return { ...input, revokedAt: null, lastUsedAt: null }
}
