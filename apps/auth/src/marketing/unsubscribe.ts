/**
 * `GET`/`POST /api/marketing/unsubscribe`, the one-click unsubscribe a product-update email points
 * at (ADR 0009).
 *
 * A `GET` never writes: mail scanners prefetch links, so the page link only redirects to the
 * person-facing page that shows a button. The `POST` is the one-click act Mail clients send, and it
 * writes the same append-only withdrawal the account page writes: stamp every open opt-in, then
 * append the `optedIn = 0` row with `source = "email-link"`. A repeated click writes no second row.
 */
import { CONSENT_WORDING_VERSION } from "../core/marketing-consent-rules"
import { verifyUnsubscribeToken } from "../core/marketing-unsubscribe"
import type { Env } from "../env"
import { json } from "./store"
import { latestConsent, userExists } from "./unsubscribe-store"
import { tokenOf } from "./unsubscribe-token"

const NO_STORE = "no-store"

/** The path the page link redirects to, in the language the token was issued in. */
function pageLocation(token: string, language: "en" | "th"): string {
	const prefix = language === "th" ? "/th/unsubscribe/" : "/unsubscribe/"
	return token === "" ? prefix : `${prefix}?t=${encodeURIComponent(token)}`
}

/** `GET` chooses the page; it reads D1 not at all, so a prefetch can never withdraw. */
async function handleGet(request: Request, env: Env): Promise<Response> {
	const token = new URL(request.url).searchParams.get("t") ?? ""
	let language: "en" | "th" = "en"
	const secret = env.MARKETING_UNSUBSCRIBE_SECRET
	if (token !== "" && secret !== undefined && secret.trim() !== "") {
		const verified = await verifyUnsubscribeToken(token, secret)
		if (verified !== null) language = verified.language
	}
	return new Response(null, {
		status: 302,
		headers: { Location: pageLocation(token, language), "cache-control": NO_STORE },
	})
}

/** `POST` verifies the capability and withdraws, in one D1 batch. */
async function handlePost(request: Request, env: Env): Promise<Response> {
	const secret = env.MARKETING_UNSUBSCRIBE_SECRET
	if (secret === undefined || secret.trim() === "") {
		return json({ error: "unsubscribe_unavailable" }, 503)
	}
	const token = await tokenOf(request)
	if (token === null || token === "") return json({ error: "invalid_token" }, 400)
	const verified = await verifyUnsubscribeToken(token, secret)
	if (verified === null) return json({ error: "invalid_token" }, 400)
	const exists = await userExists(env.DB, verified.userId)
	const latest = exists ? await latestConsent(env.DB, verified.userId) : null
	if (!exists || latest === null || Number(latest.optedIn) !== 1) {
		return json({ ok: true, alreadyUnsubscribed: true }, 200)
	}
	const now = new Date().toISOString()
	await env.DB.batch([
		env.DB.prepare(
			'update "marketingConsent" set "withdrawnAt" = ? where "userId" = ? and "optedIn" = 1 and "withdrawnAt" is null',
		).bind(now, verified.userId),
		env.DB.prepare(
			'insert into "marketingConsent" ("id", "userId", "optedIn", "wordingVersion", "source", "language", "givenAt", "withdrawnAt") values (?, ?, 0, ?, ?, ?, ?, null)',
		).bind(
			crypto.randomUUID(),
			verified.userId,
			CONSENT_WORDING_VERSION,
			"email-link",
			verified.language,
			now,
		),
	])
	return json({ ok: true, alreadyUnsubscribed: false }, 200)
}

/** The marketing unsubscribe endpoint. */
export async function handleMarketingUnsubscribe(request: Request, env: Env): Promise<Response> {
	if (request.method === "GET") return handleGet(request, env)
	if (request.method === "POST") return handlePost(request, env)
	return json({ error: "method_not_allowed" }, 405)
}
