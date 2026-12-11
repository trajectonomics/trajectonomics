import type { Env } from "./env"
import { serveFrontDoor } from "./front-door"
import { McpObject } from "./mcp-object"
import { TokenIndexObject } from "./token-object"

export { McpObject, TokenIndexObject }

/** The hosted OpenJot MCP server (mcp ADR 0001): a Worker that checks the caller, and one object per person. */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		try {
			return await serveFrontDoor(request, env)
		} catch (error) {
			console.error("mcp:", error instanceof Error ? error.message : "unknown error")
			return json(500, { error: "server-error" })
		}
	},
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
