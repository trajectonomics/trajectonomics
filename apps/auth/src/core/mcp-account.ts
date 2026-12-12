/**
 * The MCP panel's answers, as pure rules (ADR 0013): the token window an issue opens, and how the
 * MCP server's status reply is read. The endpoint modules do the calling; nothing here reads a
 * clock, a binding or a token. Times cross from the MCP server as epoch milliseconds and leave
 * here as ISO strings the page formats.
 */

/** How long an issued MCP token lives. Chat apps hold one token in their settings, so it is long; revoking is instant. */
export const MCP_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000

/** One issued token as the panel shows it: when it was issued, when it ends, and whether it is live. */
export type McpTokenView = {
	readonly issuedAt: string
	readonly expiresAt: string
	readonly revokedAt: string | null
	readonly lastUsedAt: string | null
	readonly active: boolean
}

/** One issuance fact in the Activity log: a token was issued, or revoked. */
export type McpTokenEvent = { readonly kind: "issued" | "revoked"; readonly at: string }

/** The panel's read: unavailable when the MCP server cannot be reached, or its tokens and events. */
export type McpAccountAnswer = {
	readonly available: boolean
	readonly tokens: readonly McpTokenView[]
	readonly events: readonly McpTokenEvent[]
}

/** The unavailable answer: no binding, no secret, or the MCP server would not answer. */
export const MCP_UNAVAILABLE: McpAccountAnswer = Object.freeze({
	available: false,
	tokens: Object.freeze([]),
	events: Object.freeze([]),
})

/** The window one issue opens at `nowMs`: issued now, ending one TTL later. */
export function issueWindowOf(nowMs: number): {
	readonly issuedAt: number
	readonly expiresAt: number
} {
	return { issuedAt: nowMs, expiresAt: nowMs + MCP_TOKEN_TTL_MS }
}

/** The view of a token just registered, when the status read behind it cannot be taken. */
export function issuedViewOf(window: {
	readonly issuedAt: number
	readonly expiresAt: number
}): McpTokenView {
	return {
		issuedAt: isoOf(window.issuedAt),
		expiresAt: isoOf(window.expiresAt),
		revokedAt: null,
		lastUsedAt: null,
		active: true,
	}
}

/**
 * The MCP server's status reply as the panel's answer, or the unavailable answer when the reply
 * is not the shape the admin endpoint writes. Rows that do not read are dropped, never guessed.
 */
export function mcpAnswerOf(body: unknown): McpAccountAnswer {
	if (typeof body !== "object" || body === null) return MCP_UNAVAILABLE
	const record = body as Record<string, unknown>
	if (!Array.isArray(record["tokens"]) || !Array.isArray(record["events"])) return MCP_UNAVAILABLE
	return {
		available: true,
		tokens: record["tokens"].flatMap((row) => tokenViewOf(row) ?? []),
		events: record["events"].flatMap((row) => eventOf(row) ?? []),
	}
}

type TokenRow = {
	readonly issuedAt?: unknown
	readonly expiresAt?: unknown
	readonly revokedAt?: unknown
	readonly lastUsedAt?: unknown
	readonly active?: unknown
}

function tokenViewOf(row: unknown): McpTokenView | undefined {
	if (typeof row !== "object" || row === null) return undefined
	const value = row as TokenRow
	if (!isMillis(value.issuedAt) || !isMillis(value.expiresAt) || typeof value.active !== "boolean")
		return undefined
	return {
		issuedAt: isoOf(value.issuedAt),
		expiresAt: isoOf(value.expiresAt),
		revokedAt: isMillis(value.revokedAt) ? isoOf(value.revokedAt) : null,
		lastUsedAt: isMillis(value.lastUsedAt) ? isoOf(value.lastUsedAt) : null,
		active: value.active,
	}
}

function eventOf(row: unknown): McpTokenEvent | undefined {
	if (typeof row !== "object" || row === null) return undefined
	const value = row as { readonly kind?: unknown; readonly at?: unknown }
	if ((value.kind !== "issued" && value.kind !== "revoked") || !isMillis(value.at)) return undefined
	return { kind: value.kind, at: isoOf(value.at) }
}

function isMillis(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
}

function isoOf(ms: number): string {
	return new Date(ms).toISOString()
}
