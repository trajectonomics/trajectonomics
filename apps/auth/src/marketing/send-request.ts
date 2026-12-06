/**
 * The checks before a marketing send touches D1: the method, the two secrets, the bearer, and the
 * request body's fields.
 */

import {
	DEFAULT_MARKETING_FROM,
	DEFAULT_MARKETING_REPLY_TO,
	type MarketingSendRequest,
	parseSendRequest,
} from "../core/marketing-send-rules"
import { constantTimeEqual } from "../core/marketing-unsubscribe"
import type { Env } from "../env"
import { json, parseJsonBody } from "./store"

/** A request that passed every check, with the facts the send resolves once. */
export type Prepared = {
	readonly update: MarketingSendRequest
	readonly postalAddress: string
	readonly from: string
	readonly replyTo: string | undefined
	readonly baseUrl: string
	readonly secret: string
	readonly now: string
}

function missingSecrets(env: Env): boolean {
	const send = env.MARKETING_SEND_SECRET
	const unsubscribe = env.MARKETING_UNSUBSCRIBE_SECRET
	return (
		send === undefined ||
		send.trim() === "" ||
		unsubscribe === undefined ||
		unsubscribe.trim() === ""
	)
}

/** `Authorization: Bearer <MARKETING_SEND_SECRET>`, compared without an early return. */
function authorized(request: Request, secret: string): boolean {
	const authorization = request.headers.get("authorization") ?? ""
	const prefix = "Bearer "
	if (!authorization.startsWith(prefix)) return false
	return constantTimeEqual(authorization.slice(prefix.length), secret)
}

/** The operator's From line, else the configured default, else the dedicated subdomain. */
function resolveFrom(update: MarketingSendRequest, env: Env): string {
	const chosen = (update.from ?? "").trim()
	if (chosen !== "") return chosen
	const configured = (env.MARKETING_FROM_ADDRESS ?? "").trim()
	return configured === "" ? DEFAULT_MARKETING_FROM : configured
}

/** The per-send line, else the configured one, else the human address every send replies to. */
function resolveReplyTo(update: MarketingSendRequest, env: Env): string {
	return (
		(update.replyTo ?? "").trim() ||
		(env.MARKETING_REPLY_TO ?? "").trim() ||
		DEFAULT_MARKETING_REPLY_TO
	)
}

/** The request body or the answer that refused it. */
async function readRequest(request: Request): Promise<Response | MarketingSendRequest> {
	const body = await parseJsonBody(request)
	if (!body.ok) return json({ error: "invalid_body" }, 400)
	const parsed = parseSendRequest(body.value)
	if (!parsed.ok) return json({ error: parsed.error }, 400)
	return parsed.request
}

/** The postal address from the body or the environment, which every email must show. */
function resolvePostal(update: MarketingSendRequest, env: Env): string {
	return (update.postalAddress ?? "").trim() || (env.MARKETING_POSTAL_ADDRESS ?? "").trim()
}

/** Every check before anything is read from D1. */
export async function prepareMarketingSend(
	request: Request,
	env: Env,
): Promise<Prepared | Response> {
	if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405)
	const sendSecret = env.MARKETING_SEND_SECRET
	if (missingSecrets(env) || sendSecret === undefined) {
		return json({ error: "marketing_unavailable" }, 503)
	}
	if (!authorized(request, sendSecret)) return json({ error: "unauthorized" }, 401)
	const update = await readRequest(request)
	if (update instanceof Response) return update
	const postalAddress = resolvePostal(update, env)
	if (postalAddress === "") return json({ error: "missing_postal_address" }, 400)
	return {
		update,
		postalAddress,
		from: resolveFrom(update, env),
		replyTo: resolveReplyTo(update, env),
		baseUrl: env.BETTER_AUTH_URL.replace(/\/$/, ""),
		secret: env.MARKETING_UNSUBSCRIBE_SECRET ?? "",
		now: new Date().toISOString(),
	}
}
