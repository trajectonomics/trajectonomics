import type { TokenIndex } from "../sync/token-index"
import { isActiveAt } from "../sync/token-index"

/** A validated registration: whose token, its hash, and the window it lives in. */
export type RegisterInput = {
	readonly accountId: string
	readonly tokenHash: string
	readonly issuedAt: number
	readonly expiresAt: number
}

const ACCOUNT_ID = /^[A-Za-z0-9._-]{1,128}$/
const TOKEN_HASH = /^[0-9a-f]{64}$/

/** The registration body the platform sends, or `undefined` when any field is not what issuing writes. */
export function parseRegister(body: unknown): RegisterInput | undefined {
	if (typeof body !== "object" || body === null) return undefined
	const record = body as Record<string, unknown>
	const accountId = record["accountId"]
	const tokenHash = record["tokenHash"]
	const issuedAt = record["issuedAt"]
	const expiresAt = record["expiresAt"]
	if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return undefined
	if (typeof tokenHash !== "string" || !TOKEN_HASH.test(tokenHash)) return undefined
	if (!isMillis(issuedAt) || !isMillis(expiresAt) || expiresAt <= issuedAt) return undefined
	return { accountId, tokenHash, issuedAt, expiresAt }
}

/** The revocation body the platform sends: whose token, and when the person asked. */
export function parseRevoke(
	body: unknown,
): { readonly accountId: string; readonly at: number } | undefined {
	if (typeof body !== "object" || body === null) return undefined
	const record = body as Record<string, unknown>
	const accountId = record["accountId"]
	const at = record["at"]
	if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) return undefined
	return isMillis(at) ? { accountId, at } : undefined
}

/** The account query the status read names, or `undefined` when it names nobody. */
export function parseAccountParam(url: URL): string | undefined {
	const accountId = url.searchParams.get("accountId") ?? ""
	return ACCOUNT_ID.test(accountId) ? accountId : undefined
}

/** The status answer: token rows with the hash stripped, and the issuance events. */
export type TokenStatusBody = {
	readonly tokens: readonly {
		readonly issuedAt: number
		readonly expiresAt: number
		readonly revokedAt: number | null
		readonly lastUsedAt: number | null
		readonly active: boolean
	}[]
	readonly events: readonly { readonly kind: "issued" | "revoked"; readonly at: number }[]
}

/**
 * The status the platform shows: every token without its hash, active or not, and the issuance
 * events. A hash never leaves the index, so this answer is safe to render on the account page.
 */
export async function statusBody(
	index: TokenIndex,
	accountId: string,
	now: number,
): Promise<TokenStatusBody> {
	const [tokens, events] = await Promise.all([index.issuedOf(accountId), index.eventsOf(accountId)])
	return {
		tokens: tokens.map((row) => ({
			issuedAt: row.issuedAt,
			expiresAt: row.expiresAt,
			revokedAt: row.revokedAt,
			lastUsedAt: row.lastUsedAt,
			active: isActiveAt(row, now),
		})),
		events,
	}
}

function isMillis(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
}
