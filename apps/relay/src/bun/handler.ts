import type { Server } from "bun"
import type { CoreRequest, Outcome } from "../core/index"
import { authenticate } from "./auth"
import type { Calls } from "./calls"
import type { ServerConfig } from "./config"
import { coreRequestOf, jsonResponse, responseOf } from "./http"
import type { JwksSource } from "./jwks"
import type { Live, SocketData } from "./live"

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
 * One HTTP request: `/healthz` without auth; otherwise authenticate, read the body, run the core in
 * its transaction, then announce the effects and answer. A `subscribe` effect upgrades the socket,
 * answered `undefined`, which Bun reads as the upgrade.
 */
export function createHandler(options: HandlerOptions): Handler {
	return async (request, server) => {
		if (request.method === "GET" && new URL(request.url).pathname === "/healthz") {
			return jsonResponse(200, { ok: true })
		}
		const auth = await authenticate(request, options.config, options.jwks, options.clock())
		if (!auth.ok) return unauthorized(auth.status)
		const parsed = await coreRequestOf(request)
		if (parsed instanceof Response) return parsed
		return answer(options, { request, server, core: parsed, caller: auth.accountId })
	}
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
		console.error("relay: a request failed and was rolled back", error)
		return jsonResponse(500, { error: "internal" })
	}
	options.live.announce(outcome.effects)
	const subscribe = outcome.effects.find((effect) => effect.kind === "subscribe")
	if (subscribe === undefined) return responseOf(outcome.response)
	const data = { spaceId: subscribe.space_id, accountId: turn.caller }
	return turn.server.upgrade(turn.request, { data })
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
