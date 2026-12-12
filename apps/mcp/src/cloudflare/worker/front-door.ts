import { accountOfToken, bearerOf, secretMatches } from "../../core/auth"
import type { McpConfig } from "../../core/config"
import { SERVER_INFO } from "../../core/mcp"
import { TOUCH_AFTER_MS, tokenHashOf } from "../../sync/token-index"
import { configFromEnv, type Env } from "./env"

/** The hosted OpenJot MCP server (mcp ADR 0001): a Worker that checks the caller, and one object per person. */
export async function serveFrontDoor(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "GET" && url.pathname === "/healthz") {
		return json(200, { ok: true, name: SERVER_INFO.name, version: SERVER_INFO.version })
	}
	const parsed = configFromEnv(env)
	if (!parsed.ok) {
		console.error("mcp: misconfigured", [...parsed.errors])
		return json(500, { error: "misconfigured" })
	}
	if (url.pathname === "/admin/mcp-token") return adminOf(request, env, parsed.config)
	const accountId = await accountOfRequest(request, env, parsed.config)
	if (accountId === undefined) return json(401, { error: "unauthorized" })
	const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(accountId))
	const headers = new Headers(request.headers)
	headers.set("x-mcp-account", accountId)
	return stub.fetch(new Request(request, { headers }))
}

/**
 * Who a request acts for: an operator token from the environment, or an issued token the index
 * still holds live. The issued lookup is the same rule the self-hosted handler applies.
 */
async function accountOfRequest(
	request: Request,
	env: Env,
	config: McpConfig,
): Promise<string | undefined> {
	const configured = accountOfToken(config, request.headers.get("authorization"))
	if (configured !== undefined) return configured
	const bearer = bearerOf(request.headers.get("authorization"))
	if (bearer === undefined) return undefined
	const hash = tokenHashOf(bearer)
	const row = await lookupOf(env, hash)
	if (row === undefined) return undefined
	if (row.lastUsedAt === null || Date.now() - row.lastUsedAt > TOUCH_AFTER_MS)
		await touchOf(env, hash)
	return row.accountId
}

type Lookup = { readonly accountId: string; readonly lastUsedAt: number | null }

async function lookupOf(env: Env, hash: string): Promise<Lookup | undefined> {
	const stub = env.TOKENS.get(env.TOKENS.idFromName("tokens-v1"))
	const reply = await stub.fetch(
		new Request("https://tokens/lookup", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ hash }),
		}),
	)
	if (!reply.ok) return undefined
	const body = (await reply.json()) as Lookup
	return typeof body.accountId === "string" ? body : undefined
}

async function touchOf(env: Env, hash: string): Promise<void> {
	const stub = env.TOKENS.get(env.TOKENS.idFromName("tokens-v1"))
	await stub.fetch(
		new Request("https://tokens/touch", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ hash, at: Date.now() }),
		}),
	)
}

/**
 * The platform's issued-token routes: the admin secret gates, then the token object answers.
 * The object speaks POST for mutations (see `token-http.ts`), so a public DELETE forwards as
 * POST /revoke; any other method is refused here, as the self-hosted handler refuses it.
 */
async function adminOf(request: Request, env: Env, config: McpConfig): Promise<Response> {
	const secret = config.adminSecret
	if (secret === undefined) return json(503, { error: "admin-unavailable" })
	if (!secretMatches(request.headers.get("authorization"), secret))
		return json(401, { error: "unauthorized" })
	if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE")
		return json(405, { error: "method-not-allowed" })
	const url = new URL(request.url)
	const target =
		request.method === "GET"
			? `https://tokens/status${url.search}`
			: `https://tokens/${request.method === "DELETE" ? "revoke" : "register"}`
	const body = request.method === "GET" ? undefined : await request.text()
	const stub = env.TOKENS.get(env.TOKENS.idFromName("tokens-v1"))
	return stub.fetch(
		new Request(target, {
			method: request.method === "GET" ? "GET" : "POST",
			headers: { "content-type": "application/json" },
			...(body === undefined ? {} : { body }),
		}),
	)
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
