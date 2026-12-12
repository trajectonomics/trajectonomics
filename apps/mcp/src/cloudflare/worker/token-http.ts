import { parseAccountParam, parseRegister, parseRevoke, statusBody } from "../../core/token-admin"
import type { TokenIndex } from "../../sync/token-index"

/**
 * The token object's own protocol, spoken by the front door's stub fetches and nothing else:
 * `POST /register`, `POST /revoke`, `POST /lookup`, `POST /touch`, `GET /status`. Mutations are
 * POSTs here even where the public admin route is a DELETE; the front door translates.
 */
export async function serveTokenRequest(store: TokenIndex, request: Request): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "POST" && url.pathname === "/lookup") return lookupOf(store, request)
	if (request.method === "POST" && url.pathname === "/register") return registerOf(store, request)
	if (request.method === "POST" && url.pathname === "/revoke") return revokeOf(store, request)
	if (request.method === "POST" && url.pathname === "/touch") return touchOf(store, request)
	if (request.method === "GET" && url.pathname === "/status") return statusOf(store, url)
	return json(404, { error: "not-found" })
}

async function lookupOf(store: TokenIndex, request: Request): Promise<Response> {
	const hash = hashOf(await bodyOf(request))
	if (hash === undefined) return json(400, { error: "bad-hash" })
	const row = await store.activeByHash(hash, Date.now())
	if (row === undefined) return json(404, { error: "unknown-token" })
	return json(200, { accountId: row.accountId, lastUsedAt: row.lastUsedAt })
}

async function registerOf(store: TokenIndex, request: Request): Promise<Response> {
	const input = parseRegister(await bodyOf(request))
	if (input === undefined) return json(400, { error: "bad-registration" })
	await store.registerIssued(input)
	return json(201, { ok: true })
}

async function revokeOf(store: TokenIndex, request: Request): Promise<Response> {
	const input = parseRevoke(await bodyOf(request))
	if (input === undefined) return json(400, { error: "bad-revocation" })
	const revoked = await store.revokeIssued(input.accountId, input.at)
	return json(200, { revoked })
}

async function touchOf(store: TokenIndex, request: Request): Promise<Response> {
	const body = (await bodyOf(request)) as { hash?: unknown; at?: unknown } | undefined
	const hash = hashOf(body)
	const at = body?.at
	if (hash === undefined || typeof at !== "number" || !Number.isFinite(at))
		return json(400, { error: "bad-touch" })
	await store.touchHash(hash, at)
	return json(200, { ok: true })
}

async function statusOf(store: TokenIndex, url: URL): Promise<Response> {
	const accountId = parseAccountParam(url)
	if (accountId === undefined) return json(400, { error: "account-required" })
	return json(200, await statusBody(store, accountId, Date.now()))
}

async function bodyOf(request: Request): Promise<unknown> {
	try {
		return JSON.parse(await request.text())
	} catch {
		return undefined
	}
}

function hashOf(body: unknown): string | undefined {
	if (typeof body !== "object" || body === null) return undefined
	const hash = (body as Record<string, unknown>)["hash"]
	return typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash) ? hash : undefined
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
