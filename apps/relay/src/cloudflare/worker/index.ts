import { routeOf } from "../../core/index"
import { coreRequestOf, responseOf, serverError } from "../../web/http"
import { defaultJwksSource } from "../../web/jwks"
import { authenticatePlatform } from "../../web/platform"
import { planRoute } from "../billing/routes"
import { type BillingSettings, billingFrom } from "../billing/settings"
import { polarWebhook } from "../billing/webhook"
import type { WorkerConfig } from "../config"
import { admit, bearerOf, refusedAuth } from "./admit"
import { dispatch } from "./dispatch"
import { configFromEnv, type Env, relayVarsOf } from "./env"
import { reconcileFromEnv } from "./reconcile"

export { AccountObject } from "./account-object"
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
	/** The daily reconcile with Polar (relay ADR 0002, decision 9). */
	async scheduled(
		_controller: ScheduledController,
		env: Env,
		ctx: ExecutionContext,
	): Promise<void> {
		ctx.waitUntil(reconcileFromEnv(env))
	},
}

async function serve(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url)
	if (request.method === "GET" && url.pathname === "/healthz") {
		return responseOf({ status: 200, body: { ok: true } })
	}
	const parsed = configFromEnv(env)
	const billing = billingFrom(relayVarsOf(env))
	if (!parsed.ok || !billing.ok) {
		console.error("relay: misconfigured", [
			...(parsed.ok ? [] : parsed.errors),
			...(billing.ok ? [] : billing.errors),
		])
		return responseOf({ status: 500, body: { error: "misconfigured" } })
	}
	if (request.method === "POST" && url.pathname === "/v1/billing/polar") {
		return polarWebhook({
			request,
			db: env.BILLING,
			secret: env.POLAR_WEBHOOK_SECRET,
			products: billing.settings.products,
			now: Date.now(),
		})
	}
	return relay(request, env, parsed.config, billing.settings)
}

/** Checks the caller, admits the call, then serves the plan routes or routes the call to its object. */
async function relay(
	request: Request,
	env: Env,
	config: WorkerConfig,
	settings: BillingSettings,
): Promise<Response> {
	const auth = await authenticatePlatform(bearerOf(request), config, defaultJwksSource, Date.now())
	if (!auth.ok) return refusedAuth(auth.status)
	const refusal = await admit(request, env, config, auth.sub)
	if (refusal !== undefined) return refusal
	const core = await coreRequestOf(request)
	if (core instanceof Response) return core
	const billed = await planRoute({
		core,
		caller: auth.sub,
		ip: request.headers.get("cf-connecting-ip") ?? undefined,
		db: env.BILLING,
		settings,
		token: env.POLAR_TOKEN,
		now: Date.now(),
	})
	if (billed !== undefined) return responseOf(billed)
	const routed = routeOf(core)
	if ("response" in routed) return responseOf(routed.response)
	return dispatch(request, env, config, auth.sub, core, routed.target)
}
