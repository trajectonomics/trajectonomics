import { secretMatches } from "./auth"
import type { HandlerDeps } from "./handler"
import { json } from "./handler-shared"
import { parseAccountParam, parseRegister, parseRevoke, statusBody } from "./token-admin"

/**
 * `POST|DELETE|GET /admin/mcp-token`: the platform's issued-token endpoint (auth ADR 0013). The
 * shared secret gates every method, and hashes are the only credential material that crosses.
 * The hosted Worker's front door answers the same paths from its token object; this handler is
 * the self-hosted path, and the route table calls it only there.
 */
export async function adminOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const secret = deps.config.adminSecret
	if (secret === undefined) return json(503, { error: "admin-unavailable" })
	if (!secretMatches(request.headers.get("authorization"), secret))
		return json(401, { error: "unauthorized" })
	const index = deps.tokenIndex
	if (index === undefined) return json(503, { error: "admin-unavailable" })
	if (request.method === "POST") return registerOf(deps, request)
	if (request.method === "DELETE") return revokeOf(deps, request)
	if (request.method === "GET") return statusOf(deps, request)
	return json(405, { error: "method-not-allowed" })
}

async function registerOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const body = await bodyOf(request)
	const input = parseRegister(body)
	if (input === undefined || deps.tokenIndex === undefined)
		return json(400, { error: "bad-registration" })
	await deps.tokenIndex.registerIssued(input)
	return json(201, { ok: true })
}

async function revokeOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const body = await bodyOf(request)
	const input = parseRevoke(body)
	if (input === undefined || deps.tokenIndex === undefined)
		return json(400, { error: "bad-revocation" })
	const revoked = await deps.tokenIndex.revokeIssued(input.accountId, input.at)
	return json(200, { revoked })
}

async function statusOf(deps: HandlerDeps, request: Request): Promise<Response> {
	const accountId = parseAccountParam(new URL(request.url))
	if (accountId === undefined || deps.tokenIndex === undefined)
		return json(400, { error: "account-required" })
	return json(200, await statusBody(deps.tokenIndex, accountId, deps.now()))
}

async function bodyOf(request: Request): Promise<unknown> {
	try {
		return JSON.parse(await request.text())
	} catch {
		return undefined
	}
}
