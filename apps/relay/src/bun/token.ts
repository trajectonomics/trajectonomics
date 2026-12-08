import { createLocalJWKSet, errors, type JSONWebKeySet, type JWTPayload, jwtVerify } from "jose"

/** How far the verifier lets a clock differ from the issuer's, in seconds (as `apps/data` does). */
const SKEW_SECONDS = 30

/** The longest life an accepted token may claim, in seconds. */
const MAX_LIFETIME_SECONDS = 3_600

/** The longest `sub` an accepted token may carry: the account id. */
const MAX_SUB_LENGTH = 255

/** Why a token was refused; `unknown_kid` is worth one JWKS refetch. */
export type TokenFailure = "malformed" | "unknown_kid" | "invalid"

export type TokenVerification =
	| { readonly ok: true; readonly sub: string }
	| {
			readonly ok: false
			readonly reason: TokenFailure
	  }

export type TokenInput = {
	readonly jwks: JSONWebKeySet
	readonly issuer: string
	readonly audience: string
	readonly nowSeconds: number
}

/**
 * Verifies one access token: EdDSA only, this issuer, this audience, a `sub`, and a life of an hour
 * at most. Pure: the key set and the time arrive as arguments.
 */
export async function verifyToken(token: string, input: TokenInput): Promise<TokenVerification> {
	if (token.split(".").length !== 3) return { ok: false, reason: "malformed" }
	let payload: JWTPayload
	try {
		const result = await jwtVerify(token, createLocalJWKSet(input.jwks), {
			algorithms: ["EdDSA"],
			issuer: input.issuer,
			audience: input.audience,
			requiredClaims: ["exp", "iat", "sub"],
			currentDate: new Date(input.nowSeconds * 1000),
			clockTolerance: SKEW_SECONDS,
		})
		payload = result.payload
	} catch (error) {
		if (error instanceof errors.JWKSNoMatchingKey) return { ok: false, reason: "unknown_kid" }
		return { ok: false, reason: "invalid" }
	}
	return claimsHold(payload, input.nowSeconds)
		? { ok: true, sub: payload.sub as string }
		: { ok: false, reason: "invalid" }
}

/** The claims jose does not check: `iat` not in the future, a short life, and a bounded `sub`. */
function claimsHold(payload: JWTPayload, nowSeconds: number): boolean {
	const { iat, exp, sub } = payload
	if (typeof iat !== "number" || typeof exp !== "number") return false
	if (iat > nowSeconds + SKEW_SECONDS) return false
	if (exp - iat > MAX_LIFETIME_SECONDS) return false
	return typeof sub === "string" && sub.length > 0 && sub.length <= MAX_SUB_LENGTH
}
