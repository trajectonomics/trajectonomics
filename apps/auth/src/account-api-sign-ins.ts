/**
 * `GET /account/sign-ins` (ADR 0008 §1 and §2): the only endpoint on the account audience, so a
 * phone reads its own Live Sign-in count with a bearer access token and never a browser cookie.
 * The token's `azp` names the client whose count is answered; it must be a client that asks for the
 * account audience.
 */
import { createAuthEndpoint } from "better-auth/api"
import { verifyJWT } from "better-auth/plugins/jwt"
import { asDate, bearerToken, NO_STORE, unauthorized } from "./account-api-http"
import { OAUTH_CLIENTS } from "./core/clients"
import { acceptedIssuers } from "./core/issuers"
import { liveSignIns, type RefreshTokenRow } from "./core/live-sign-ins"
import { ACCOUNT_AUDIENCE, REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS } from "./core/resources"
import { jwtPluginOptions } from "./jwt-options"
import { findAllPages } from "./oauth/adapter"
import { findConsent } from "./oauth/store"

/**
 * The endpoint, with the verifier pointed at the account audience. A token may name the current
 * issuer or any legacy issuer still in the switch (ADR 0006); the signature is checked against this
 * Worker's own `jwks` either way, and the audience and `azp` checks do not change.
 */
export function accountSignIns(input: { baseURL: string; legacyIssuers?: string | undefined }) {
	const issuers = acceptedIssuers(input.baseURL, input.legacyIssuers)
	return createAuthEndpoint("/account/sign-ins", { method: "GET" }, async (ctx) => {
		const token = bearerToken(ctx)
		if (token === null) throw unauthorized("invalid_request")
		const payload = await verifyAcceptedIssuer(token, issuers)
		if (payload === null) throw unauthorized("invalid_token")
		const { userId, clientId } = accountClientOf(payload)
		// Paged: a rotated-away row is filtered by `revoked` in the query, and the adapter's default
		// page is 100 rows, so a person with many chains must still be counted whole.
		const heads = await findAllPages<RefreshTokenRow>(ctx, "oauthRefreshToken", [
			{ field: "userId", value: userId },
			{ field: "clientId", value: clientId },
			{ field: "revoked", operator: "eq", value: null },
		])
		const consent = await findConsent(ctx, clientId, userId)
		ctx.setHeader("Cache-Control", NO_STORE)
		return ctx.json({
			clientId,
			liveSignIns: liveSignIns({
				heads,
				approvedAt: consent === null ? null : asDate(consent.createdAt),
				now: new Date(),
				lifetimeSeconds: REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS,
			}),
		})
	})
}

/**
 * The payload of a token whose signature and claims hold for one of the accepted issuers, or null.
 * `verifyJWT` refuses a token that names any other issuer, so a legacy token is verified again
 * against the same own `jwks`; nothing about the key set, audience or `azp` checks changes.
 */
async function verifyAcceptedIssuer(token: string, issuers: readonly string[]) {
	for (const issuer of issuers) {
		const payload = await verifyJWT(
			token,
			jwtPluginOptions({ baseURL: issuer, audience: ACCOUNT_AUDIENCE }),
		)
		if (payload !== null) return payload
	}
	return null
}

/** The claims this endpoint reads; `verifyJWT` has already checked the signature and the rest. */
type AccountClaims = {
	readonly sub?: unknown
	readonly azp?: unknown
	readonly cnf?: unknown
}

/** The token's user and client, or `invalid_token` when either is missing or not on the audience. */
function accountClientOf(payload: AccountClaims): { userId: string; clientId: string } {
	if (typeof payload.sub !== "string" || payload.sub === "") throw unauthorized("invalid_token")
	// A sender-constrained token (RFC 9449 DPoP, RFC 8705) must prove its key; this endpoint takes
	// plain bearer tokens only, so it refuses one rather than accept it without the proof.
	if (payload.cnf !== undefined) throw unauthorized("invalid_token")
	if (typeof payload.azp !== "string") throw unauthorized("invalid_token")
	const client = OAUTH_CLIENTS.find((entry) => entry.clientId === payload.azp)
	if (client === undefined || client.resource !== ACCOUNT_AUDIENCE) {
		throw unauthorized("invalid_token")
	}
	return { userId: payload.sub, clientId: client.clientId }
}
