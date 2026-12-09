import type { Server } from "bun"
import type { CoreRequest, Outcome } from "../core/index"
import { coreRequestOf, jsonResponse, responseOf, serverError } from "../web/http"
import type { JwksSource } from "../web/jwks"
import { authenticate } from "./auth"
import type { Calls } from "./calls"
import type { ServerConfig } from "./config"
import type { Live, SocketData } from "./live"
import { loopbackRefusal } from "./loopback"

export type HandlerOptions = {
	readonly config: ServerConfig
	readonly jwks: JwksSource
	readonly calls: Calls
	readonly live: Live
	readonly clock: () => number
}

export type Handler = (
	request: Request,
	server: Server<SocketData>,
) => Promise<Response | undefined>

/**
 * One HTTP request: `/healthz` without auth; a relay with no token serves only its own machine; otherwise
 * authenticate, read the body, run the core in its transaction, then announce the effects and answer. A
 * `subscribe` effect upgrades the socket, answered `undefined`, which Bun reads as the upgrade.
 */
export function createHandler(options: HandlerOptions): Handler {
	return async (request, server) => {
		// A malformed Host header leaves Bun a bare path as the URL, which no later step could parse.
		if (!URL.canParse(request.url)) return jsonResponse(400, { error: "bad-host" })
		if (request.method === "GET" && new URL(request.url).pathname === "/healthz") {
			return jsonResponse(200, { ok: true })
		}
		const admitted = await admit(request, options)
		if (admitted instanceof Response) return admitted
		// Draining past the limit keeps the `413` answer from being lost to the socket closing over unread bytes.
		const parsed = await coreRequestOf(request, { drainBodyPastLimit: true })
		if (parsed instanceof Response) return parsed
		return answer(options, { request, server, core: parsed, caller: admitted.accountId })
	}
}

/** The refusal for a request, or the account it acts as: a relay with no token serves only its own machine, then auth. */
async function admit(
	request: Request,
	options: HandlerOptions,
): Promise<Response | { readonly accountId: string }> {
	if (options.config.auth === "none" && options.config.token === null) {
		const refused = loopbackRefusal(request)
		if (refused !== undefined) return refused
	}
	const auth = await authenticate(request, options.config, options.jwks, options.clock())
	return auth.ok ? { accountId: auth.accountId } : unauthorized(auth.status)
}

type Turn = {
	readonly request: Request
	readonly server: Server<SocketData>
	readonly core: CoreRequest
	readonly caller: string
}

/** Runs the call, announces its effects once committed, then upgrades or answers. */
function answer(options: HandlerOptions, turn: Turn): Response | undefined {
	let outcome: Outcome
	try {
		outcome = options.calls.call(turn.caller, turn.core)
	} catch (error) {
		return serverError(error)
	}
	options.live.announce(outcome.effects)
	const subscribe = outcome.effects.find((effect) => effect.kind === "subscribe")
	if (subscribe === undefined) return responseOf(outcome.response)
	const data = { spaceId: subscribe.space_id, accountId: turn.caller }
	return turn.server.upgrade(turn.request, { data, headers: outcome.response.headers ?? {} })
		? undefined
		: jsonResponse(400, { error: "bad-upgrade" })
}

function unauthorized(status: 401 | 503): Response {
	if (status === 503) return jsonResponse(503, { error: "auth-unavailable" })
	return new Response(JSON.stringify({ error: "unauthorized" }), {
		status: 401,
		headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
	})
}
