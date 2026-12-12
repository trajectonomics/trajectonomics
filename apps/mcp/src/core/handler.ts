import type { Random } from "@trajectonomics/sync-core"
import type { syncSpace } from "../sync/reader"
import type { McpStore } from "../sync/store"
import type { TokenIndex } from "../sync/token-index"
import { needsTouch, tokenHashOf } from "../sync/token-index"
import { accountOfToken, bearerOf } from "./auth"
import type { McpConfig } from "./config"
import { adminOf } from "./handler-admin"
import { callTool } from "./handler-call"
import { setupInvite } from "./handler-setup"
import { json } from "./handler-shared"
import { handleRpc, rpcErrorBody, SERVER_INFO } from "./mcp"

/** What the shared HTTP handler needs, whichever adapter hosts it. */
export type HandlerDeps = {
	readonly config: McpConfig
	readonly store: McpStore
	readonly random: Random
	readonly now: () => number
	readonly fetchFn?: typeof fetch
	readonly syncSpaceFn?: typeof syncSpace
	/** The issued-token index, on the self-hosted adapter. The hosted front door resolves issued tokens itself. */
	readonly tokenIndex?: TokenIndex
	/**
	 * The account a front door already authenticated for this request. Only the hosted object
	 * adapter sets it: the object is reachable only through the Worker that verified the token.
	 */
	readonly trustedAccountOf?: (request: Request) => string | undefined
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
	if (url.pathname === "/admin/mcp-token") return adminOf(deps, request)
	return json(404, { error: "not-found" })
}

async function mcpOf(deps: HandlerDeps, request: Request): Promise<Response> {
	if (request.method !== "POST")
		return json(405, rpcErrorBody(null, -32600, "this transport answers POST only"))
	const accountId = await accountOfRequest(deps, request)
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

/**
 * Who this request acts for: the front door's word when it has already authenticated, then an
 * operator token, then an issued token the index still holds live. An issued token's last-used
 * mark refreshes at most once per touch window, so a busy chat app does not write on every call.
 */
async function accountOfRequest(deps: HandlerDeps, request: Request): Promise<string | undefined> {
	const trusted = deps.trustedAccountOf?.(request)
	if (trusted !== undefined) return trusted
	const header = request.headers.get("authorization")
	const configured = accountOfToken(deps.config, header)
	if (configured !== undefined) return configured
	const index = deps.tokenIndex
	const bearer = bearerOf(header)
	if (index === undefined || bearer === undefined) return undefined
	const now = deps.now()
	const row = await index.activeByHash(tokenHashOf(bearer), now)
	if (row === undefined) return undefined
	if (needsTouch(row, now)) await index.touchHash(row.tokenHash, now)
	return row.accountId
}

async function setupOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const accountId = await accountOfRequest(deps, request)
	if (accountId === undefined) return json(401, { error: "unauthorized" })
	let body: unknown
	try {
		body = JSON.parse(await request.text())
	} catch {
		return json(400, { error: "bad-json" })
	}
	return setupInvite(deps, accountId, body)
}
