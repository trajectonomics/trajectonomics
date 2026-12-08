import { responseOf } from "../../web/http"
import type { BillingDb } from "./db"
import { holderRows } from "./facts"
import { parsePolarSubscription, subscriptionFor } from "./polar-api"
import { entitledFor, type PolarProduct } from "./rules"
import { verifyStandardWebhook } from "./signature"
import { grantAccounts, upsertSubscription } from "./writes"

/** The events that change a subscription; every other event is answered `202` and ignored. */
const SUBSCRIPTION_EVENTS: ReadonlySet<string> = new Set([
	"subscription.created",
	"subscription.active",
	"subscription.updated",
	"subscription.canceled",
	"subscription.uncanceled",
	"subscription.revoked",
	"subscription.past_due",
])

const accepted = () => responseOf({ status: 202, body: { ok: true } })

/** The most body a webhook reads: a Polar subscription event is a few kilobytes. */
const BODY_LIMIT = 256 * 1024

/** The body as text, or `undefined` when it is over `BODY_LIMIT`; it reads no more than one chunk past the limit. */
async function boundedText(request: Request): Promise<string | undefined> {
	if (Number(request.headers.get("content-length") ?? 0) > BODY_LIMIT) return undefined
	const reader = request.body?.getReader()
	if (reader === undefined) return ""
	const chunks: Uint8Array[] = []
	let size = 0
	for (let read = await reader.read(); !read.done; read = await reader.read()) {
		size += read.value.byteLength
		if (size > BODY_LIMIT) {
			await reader.cancel()
			return undefined
		}
		chunks.push(read.value)
	}
	return new Response(new Blob(chunks)).text()
}

/**
 * `POST /v1/billing/polar`. Verifies the signature, stores a subscription when it is newer than the one held, then covers
 * every account its holder now entitles. A webhook never starts a lapse: that is the reconcile's job.
 */
export async function polarWebhook(input: {
	readonly request: Request
	readonly db: BillingDb
	readonly secret: string | undefined
	readonly products: readonly PolarProduct[]
	readonly now: number
}): Promise<Response> {
	if (input.secret === undefined) return responseOf({ status: 404, body: { error: "not-found" } })
	const body = await boundedText(input.request)
	if (body === undefined) return responseOf({ status: 413, body: { error: "too-large" } })
	const headers = input.request.headers
	const verified = await verifyStandardWebhook({
		secret: input.secret,
		headers: {
			id: headers.get("webhook-id"),
			timestamp: headers.get("webhook-timestamp"),
			signature: headers.get("webhook-signature"),
		},
		body,
		now: input.now,
	})
	if (!verified) return responseOf({ status: 401, body: { error: "unauthorized" } })
	const event = eventOf(body)
	if (event === undefined) return responseOf({ status: 400, body: { error: "bad-json" } })
	if (!SUBSCRIPTION_EVENTS.has(event.type)) return accepted()
	const polar = parsePolarSubscription(event.data)
	if (polar === undefined) return responseOf({ status: 400, body: { error: "bad-payload" } })
	const sub = subscriptionFor(polar, input.products)
	if (sub === undefined) return accepted()
	await input.db.batch([upsertSubscription(input.db, sub)])
	const { subs, seats } = await holderRows(input.db, sub.holder)
	const entitled = entitledFor(sub.holder, subs, seats)
	if (entitled.length > 0) await input.db.batch(grantAccounts(input.db, entitled, input.now))
	return accepted()
}

/** The event's type and data, or `undefined` when the body is not a JSON object with a string type. */
function eventOf(text: string): { type: string; data: unknown } | undefined {
	try {
		const value: unknown = JSON.parse(text)
		if (typeof value !== "object" || value === null) return undefined
		const { type, data } = value as { type?: unknown; data?: unknown }
		return typeof type === "string" ? { type, data } : undefined
	} catch {
		return undefined
	}
}
