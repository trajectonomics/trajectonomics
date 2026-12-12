import { DurableObject } from "cloudflare:workers"
import { createFetchHandler } from "../../core/handler"
import { systemRandom } from "../../core/random"
import { DoStore } from "./do-store"
import { configFromEnv, type Env } from "./env"

/** One person's MCP state: their grants and the decrypted caches of the spaces they granted. */
export class McpObject extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env)
		this.ctx.blockConcurrencyWhile(async () => {
			this.ctx.storage.sql.exec(
				"create table if not exists grants (account_id text not null, space_id text not null, primary key (account_id, space_id));" +
					"create table if not exists spaces (account_id text not null, space_id text not null, state text not null, primary key (account_id, space_id))",
			)
		})
	}

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("x-mcp-account") === null)
			return json(400, { error: "bad-internal-call" })
		const parsed = configFromEnv(this.env)
		if (!parsed.ok) return json(500, { error: "misconfigured" })
		const store = new DoStore(this.ctx.storage.sql, parsed.config.grants)
		const handler = createFetchHandler({
			config: parsed.config,
			store,
			// The front door authenticated this caller, static token or issued, before routing here.
			trustedAccountOf: (req) => req.headers.get("x-mcp-account") ?? undefined,
			random: systemRandom,
			now: () => Date.now(),
		})
		return handler(request)
	}
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	})
}
