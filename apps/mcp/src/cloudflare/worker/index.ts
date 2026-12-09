import { accountOfToken } from "../../core/auth"
import { SERVER_INFO } from "../../core/mcp"
import { configFromEnv, type Env } from "./env"
import { McpObject } from "./mcp-object"

export { McpObject }

/** The hosted OpenJot MCP server (mcp ADR 0001): a Worker that checks the caller, and one object per person. */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		try {
			return await serve(request, env)
		} catch (error) {
			console.error("mcp:", error instanceof Error ? error.message : "unknown error")
			return json(500, { error: "server-error" })
		}
	},
}

async function serve(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "GET" && url.pathname === "/healthz") {
		return json(200, { ok: true, name: SERVER_INFO.name, version: SERVER_INFO.version })
	}
	const parsed = configFromEnv(env)
	if (!parsed.ok) {
		console.error("mcp: misconfigured", [...parsed.errors])
		return json(500, { error: "misconfigured" })
	}
	const accountId = accountOfToken(parsed.config, request.headers.get("authorization"))
	if (accountId === undefined) return json(401, { error: "unauthorized" })
	const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(accountId))
	const headers = new Headers(request.headers)
	headers.set("x-mcp-account", accountId)
	return stub.fetch(new Request(request, { headers }))
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
