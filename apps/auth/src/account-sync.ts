/**
 * `GET /account/sync` (ADR 0008 §7), served at `/api/auth/account/sync`: the session-scoped read the
 * Account page's Sync panel makes. The Worker signs a short-lived platform token for the one person
 * who is signed in, with the relay as its audience, and reads that person's spaces through the
 * `RELAY` service binding. The token never leaves the Worker, and the answer names account IDs and
 * roles only.
 */
import type { Fetcher } from "@cloudflare/workers-types"
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { signJWT } from "better-auth/plugins/jwt"
import { NO_STORE } from "./account-api-http"
import { readSyncSpaces } from "./account-sync-relay"
import { RELAY_AUDIENCE } from "./core/resources"
import type { SyncAnswer } from "./core/sync-spaces"
import { jwtPluginOptions } from "./jwt-options"

/** What the panel shows when the relay cannot answer: no spaces, and nothing about why. */
const UNAVAILABLE: SyncAnswer = { available: false, spaces: [] }

type SignContext = Parameters<typeof signJWT>[0]

/** The endpoint. A deployment without the `RELAY` binding answers `available: false`. */
export function accountSync(input: { baseURL: string; relay?: Fetcher | undefined }) {
	return createAuthEndpoint(
		"/account/sync",
		{ method: "GET", use: [sessionMiddleware] },
		async (ctx) => {
			const userId = ctx.context.session.user.id
			const answer =
				input.relay === undefined
					? UNAVAILABLE
					: await answerFor(ctx, input.baseURL, input.relay, userId)
			ctx.setHeader("Cache-Control", NO_STORE)
			return ctx.json(answer)
		},
	)
}

/** The panel's answer for one person: the relay's spaces, or unavailable when it cannot answer. */
async function answerFor(
	ctx: SignContext,
	baseURL: string,
	relay: Fetcher,
	userId: string,
): Promise<SyncAnswer> {
	try {
		const bearer = await signRelayToken(ctx, baseURL, userId)
		const read = await readSyncSpaces(relay, bearer)
		return read === undefined
			? UNAVAILABLE
			: { available: true, accountId: userId, spaces: read.spaces }
	} catch {
		return UNAVAILABLE
	}
}

/**
 * A platform token for this one person. It carries an `iat`, which the relay requires, and the
 * plugin's own lifetime (fifteen minutes), so the relay accepts it as its own issuer's token.
 */
function signRelayToken(ctx: SignContext, baseURL: string, userId: string): Promise<string> {
	return signJWT(ctx, {
		options: jwtPluginOptions({ baseURL, audience: RELAY_AUDIENCE }),
		payload: { iat: Math.floor(Date.now() / 1000), sub: userId, aud: RELAY_AUDIENCE },
	})
}
