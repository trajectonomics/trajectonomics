/**
 * The small HTTP pieces the account API shares: the bearer header, the RFC 6750 refusal and the
 * stored-date read. Kept apart so each endpoint file stays readable.
 */
import { APIError } from "better-auth/api"
import { asIsoString } from "./oauth/format"

/** Every account API answer, including a refusal, is uncacheable. */
export const NO_STORE = "no-store"

/** The `Authorization: Bearer <token>` value, or null when the header is absent or not a bearer. */
export function bearerToken(ctx: {
	headers?: Headers | undefined
	request?: Request | undefined
}): string | null {
	const header =
		ctx.request?.headers.get("authorization") ?? ctx.headers?.get("authorization") ?? null
	if (header === null) return null
	const match = /^Bearer\s+(\S+)$/i.exec(header)
	return match?.[1] ?? null
}

/**
 * The RFC 6750 answer: `invalid_request` when the request carries no usable bearer token, and
 * `invalid_token` when a token fails any check.
 */
export function unauthorized(error: "invalid_request" | "invalid_token"): APIError {
	return new APIError(
		"UNAUTHORIZED",
		{ error },
		{
			"WWW-Authenticate": error === "invalid_token" ? 'Bearer error="invalid_token"' : "Bearer",
			"Cache-Control": NO_STORE,
		},
	)
}

/** A stored date as a `Date`, or null when the value cannot be read. */
export function asDate(value: unknown): Date | null {
	const iso = asIsoString(value)
	return iso === null ? null : new Date(iso)
}
