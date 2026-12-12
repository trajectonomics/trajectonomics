import { DurableObject } from "cloudflare:workers"
import { DoTokenStore, ensureTokenTables } from "./do-token-store"
import type { Env } from "./env"
import { serveTokenRequest } from "./token-http"

/**
 * The one token object: every issued token's hash, its window and its person's events (auth ADR
 * 0013). Only the Worker front door holds the namespace, so no client reaches it directly; the
 * front door checks the admin secret before forwarding, and looks up hashes for authentication.
 * The request routing lives in `token-http.ts`, where tests can reach it without a runtime.
 */
export class TokenIndexObject extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env)
		this.ctx.blockConcurrencyWhile(async () => {
			ensureTokenTables(this.ctx.storage.sql)
		})
	}

	override fetch(request: Request): Promise<Response> {
		return serveTokenRequest(new DoTokenStore(this.ctx.storage.sql), request)
	}
}
