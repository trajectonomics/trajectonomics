import { createHmac } from "node:crypto"
import type { CoreRequest } from "../../core/index"
import type { BillingDb } from "./db"
import { type PlanRouteInput, planRoute } from "./routes"
import { NOW, PRODUCTS, SETTINGS } from "./test-billing"
import { polarWebhook } from "./webhook"

/** The calls billing's unit tests make: a signed webhook delivery, and a plan route as one account. */

/** A Standard Webhooks request to the webhook, signed with `signWith`'s key and checked against `configured`. */
export async function hook(
	db: BillingDb,
	body: string,
	signWith: string,
	configured: string | undefined,
): Promise<Response> {
	const id = `msg_${crypto.randomUUID()}`
	const ts = String(Math.floor(NOW / 1000))
	const key = Buffer.from(signWith.replace(/^whsec_/, ""), "base64")
	const signature = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")
	const request = new Request("https://relay.test/v1/billing/polar", {
		method: "POST",
		headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${signature}` },
		body,
	})
	return polarWebhook({ request, db, secret: configured, products: PRODUCTS, now: NOW })
}

/** A plan route call as `caller`; `token` is the Polar token the checkout uses. */
export async function plan(
	db: BillingDb,
	caller: string,
	method: string,
	path: string,
	body?: unknown,
	options: { ip?: string; token?: string } = {},
): Promise<{ status: number; body: unknown }> {
	const core: CoreRequest = { method, path, query: {}, body }
	const input: PlanRouteInput = {
		core,
		caller,
		ip: options.ip,
		db,
		settings: SETTINGS,
		token: options.token,
		now: NOW,
	}
	const answer = await planRoute(input)
	if (answer === undefined) throw new Error(`no plan route for ${method} ${path}`)
	return { status: answer.status, body: answer.body }
}
