/**
 * The capability token in a product-update email's unsubscribe link.
 *
 * The token carries the person (`u`), the language they read (`l`) and when it was issued (`i`),
 * signed with HMAC-SHA256 under `MARKETING_UNSUBSCRIBE_SECRET`. A link therefore needs no Better
 * Auth session: holding the link is the capability, and the signature stops anyone from changing
 * the user id or minting a token of their own. Verification compares in constant time (ADR 0009).
 *
 * Pure: secrets, times and bytes arrive as arguments. D1 and `fetch` stay outside `src/core/`.
 */
import type { ConsentLanguage } from "./marketing-consent-rules"
import { base64UrlDecode, base64UrlEncode, signatureOf } from "./marketing-token-codec"

const encoder = new TextEncoder()

/** The token's signed payload. Short keys keep the visible link short. */
type TokenPayload = {
	readonly u: string
	readonly l: ConsentLanguage
	readonly i: number
}

/** The three facts a verified token yields. */
export type UnsubscribeToken = {
	readonly userId: string
	readonly language: ConsentLanguage
	readonly issuedAt: number
}

/**
 * Compares two strings by their UTF-8 bytes without returning early.
 *
 * A length mismatch is folded into the difference, so both a wrong-length and a wrong-byte token
 * take the same path and leak no prefix length.
 */
export function constantTimeEqual(a: string, b: string): boolean {
	const left = encoder.encode(a)
	const right = encoder.encode(b)
	let difference = left.length ^ right.length
	const length = Math.max(left.length, right.length)
	for (let index = 0; index < length; index += 1) {
		difference |= (left[index] ?? 0) ^ (right[index] ?? 0)
	}
	return difference === 0
}

/** Whether a decoded object carries exactly the three facts a token may name. */
function isPayload(record: Record<string, unknown>): record is TokenPayload {
	return (
		typeof record["u"] === "string" &&
		record["u"].trim() !== "" &&
		(record["l"] === "en" || record["l"] === "th") &&
		typeof record["i"] === "number" &&
		Number.isFinite(record["i"])
	)
}

/** The payload a segment holds, or null when it is not base64url JSON of our shape. */
function payloadOf(encoded: string): TokenPayload | null {
	const bytes = base64UrlDecode(encoded)
	if (bytes === null) return null
	let parsed: unknown
	try {
		parsed = JSON.parse(new TextDecoder().decode(bytes))
	} catch {
		return null
	}
	if (typeof parsed !== "object" || parsed === null) return null
	const record = parsed as Record<string, unknown>
	if (!isPayload(record)) return null
	return { u: record["u"], l: record["l"], i: record["i"] }
}

/** A token for one person in one language, at one time. */
export async function signUnsubscribeToken(input: {
	readonly userId: string
	readonly language: ConsentLanguage
	readonly issuedAt: number
	readonly secret: string
}): Promise<string> {
	const payload: TokenPayload = {
		u: input.userId,
		l: input.language,
		i: input.issuedAt,
	}
	const encoded = base64UrlEncode(encoder.encode(JSON.stringify(payload)))
	const signature = base64UrlEncode(await signatureOf(input.secret, encoded))
	return `${encoded}.${signature}`
}

/** The facts a token stands for, or null when its shape or signature is wrong. */
export async function verifyUnsubscribeToken(
	token: string,
	secret: string,
): Promise<UnsubscribeToken | null> {
	const parts = token.split(".")
	if (parts.length !== 2) return null
	const [encoded, signature] = parts
	if (encoded === undefined || signature === undefined) return null
	if (encoded === "" || signature === "") return null
	const expected = base64UrlEncode(await signatureOf(secret, encoded))
	if (!constantTimeEqual(signature, expected)) return null
	const payload = payloadOf(encoded)
	if (payload === null) return null
	return { userId: payload.u, language: payload.l, issuedAt: payload.i }
}
