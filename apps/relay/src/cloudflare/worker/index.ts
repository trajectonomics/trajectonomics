import { routeOf } from "../../core/index"
import { coreRequestOf, responseOf, serverError } from "../../web/http"
import { defaultJwksSource } from "../../web/jwks"
import { authenticatePlatform } from "../../web/platform"
import { bearerOf } from "../admin-token"
import type { WorkerConfig } from "../config"
import { isCreate } from "../worker-route"
import { adminRoute } from "./admin"
import { dispatch } from "./dispatch"
import { configFromEnv, type Env } from "./env"

export { AccountObject } from "./account-object"
export { GuardObject } from "./guard-object"
export { SpaceObject } from "./space-object"

/** The hosted relay (relay ADR 0002): a Worker that checks the caller, and Durable Objects that hold the data. */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		try {
			return await serve(request, env)
		} catch (error) {
			return serverError(error)
		}
	},
}

async function serve(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "GET" && url.pathname === "/healthz") {
		return responseOf({ status: 200, body: { ok: true } })
	}
	const admin = await adminRoute(request, env)
	if (admin !== undefined) return admin
	const parsed = configFromEnv(env)
	if (!parsed.ok) {
		console.error("relay: misconfigured", parsed.errors)
		return responseOf({ status: 500, body: { error: "misconfigured" } })
	}
	const config = parsed.config
	const auth = await authenticatePlatform(bearerOf(request), config, defaultJwksSource, Date.now())
	if (!auth.ok) return refusedAuth(auth.status)
	const refusal = await admit(request, env, config, auth.sub)
	if (refusal !== undefined) return refusal
	const core = await coreRequestOf(request)
	if (core instanceof Response) return core
	const routed = routeOf(core)
	if ("response" in routed) return responseOf(routed.response)
	return dispatch(request, env, config, auth.sub, core, routed.target)
}

function refusedAuth(status: 401 | 503): Response {
	if (status === 503) return responseOf({ status: 503, body: { error: "auth-unavailable" } })
	return responseOf({
		status: 401,
		body: { error: "unauthorized" },
		headers: { "www-authenticate": "Bearer" },
	})
}

/** The stage gate, then the request limits: `undefined` when the call may go on (relay ADR 0002, decisions 4 and 5). */
async function admit(
	request: Request,
	env: Env,
	config: WorkerConfig,
	caller: string,
): Promise<Response | undefined> {
	if (config.stage === "allow-list" && !config.allowedAccounts.has(caller)) {
		return responseOf({ status: 403, body: { error: "closed-beta" } })
	}
	const tooMany = responseOf({ status: 429, body: { error: "rate-limited", retry_after: 60 } })
	if (!(await env.REQUESTS.limit({ key: caller })).success) return tooMany
	const path = new URL(request.url).pathname
	if (
		isCreate({ method: request.method, path }) &&
		!(await env.CREATES.limit({ key: caller })).success
	) {
		return tooMany
	}
	return undefined
}
