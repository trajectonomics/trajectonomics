import type { Random } from "@trajectonomics/sync-core"
import type { syncSpace } from "../sync/reader"
import type { McpStore } from "../sync/store"
import { accountOfToken } from "./auth"
import type { McpConfig } from "./config"
import { callTool } from "./handler-call"
import { setupInvite } from "./handler-setup"
import { json } from "./handler-shared"
import { handleRpc, rpcErrorBody, SERVER_INFO } from "./mcp"

/** What the shared HTTP handler needs, whichever adapter hosts it. */
export type HandlerDeps = {
	readonly config: McpConfig
	readonly store: McpStore
	readonly random: Random
	readonly now?: () => number
	readonly fetchFn?: typeof fetch
	readonly syncSpaceFn?: typeof syncSpace
}

/** The one fetch handler both adapters serve: the hosted Worker and the self-hosted Bun server. */
export function createFetchHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
	return async (request) => {
		const route = await routeOf(deps, request)
		return route
	}
}

async function routeOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "GET" && url.pathname === "/healthz") {
		return json(200, { ok: true, name: SERVER_INFO.name, version: SERVER_INFO.version })
	}
	if (url.pathname === "/mcp") return mcpOf(deps, request)
	if (url.pathname === "/setup/invite" && request.method === "POST") return setupOf(deps, request)
	return json(404, { error: "not-found" })
}

async function mcpOf(deps: HandlerDeps, request: Request): Promise<Response> {
	if (request.method !== "POST")
		return json(405, rpcErrorBody(null, -32600, "this transport answers POST only"))
	const accountId = accountOfToken(deps.config, request.headers.get("authorization"))
	if (accountId === undefined) return json(401, rpcErrorBody(null, -32001, "unauthorized"))
	let message: unknown
	try {
		message = JSON.parse(await request.text())
	} catch {
		return json(400, rpcErrorBody(null, -32700, "parse error"))
	}
	const outcome = await handleRpc(message, (name, args) => callTool(deps, accountId, name, args))
	return outcome.status === 202
		? new Response(null, { status: 202 })
		: json(outcome.status, outcome.body)
}

async function setupOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const accountId = accountOfToken(deps.config, request.headers.get("authorization"))
	if (accountId === undefined) return json(401, { error: "unauthorized" })
	let body: unknown
	try {
		body = JSON.parse(await request.text())
	} catch {
		return json(400, { error: "bad-json" })
	}
	return setupInvite(deps, accountId, body)
}
