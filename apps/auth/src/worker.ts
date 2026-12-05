import { createAuth } from "./auth"
import { buildLineProvider } from "./auth-providers"
import { languagePageRedirect, type PageLanguageRedirect } from "./core/language-page"
import { authHandlerPath } from "./core/route"
import { withSecurityHeaders } from "./core/security-headers"
import { signInPageAttributes } from "./core/sign-in-page"
import type { Env } from "./env"
import { handleMarketingSend } from "./marketing/send"
import { handleMarketingUnsubscribe } from "./marketing/unsubscribe"
import { retryPendingDeletions } from "./pending-deletion-retry"

/** The status a page rule answers with: back to the page, with the choice stored or followed. */
const FOUND = 302

/** The page rule's redirect is state, so no cache may keep it. */
const NO_STORE = "no-store"

/** The two sign-in pages whose methods depend on the visitor and on the app asking. */
const SIGN_IN_PAGE_PATHS: readonly string[] = Object.freeze(["/sign-in/", "/th/sign-in/"])

/** The marketing endpoints, dispatched before Better Auth so they never reach its session rules. */
const MARKETING_SEND_PATH = "/api/marketing/send"
const MARKETING_UNSUBSCRIBE_PATH = "/api/marketing/unsubscribe"

/**
 * Whether a path is one Better Auth answers. The Worker runs first for these and for the pages, and
 * this is the line between them: everything under `/api/` and `/.well-known/`, and the `/jwks`
 * alias, is the library's; every other path is a page or an asset.
 */
function isAuthEndpointPath(pathname: string): boolean {
	return (
		pathname === "/jwks" || pathname.startsWith("/api/") || pathname.startsWith("/.well-known/")
	)
}

/** The answer to a page rule: a bodyless 302 with the cookies and `Vary` the rule asks for. */
function redirectResponse(redirect: PageLanguageRedirect): Response {
	const headers = new Headers({ Location: redirect.location, "Cache-Control": NO_STORE })
	if (redirect.vary !== undefined) headers.set("Vary", redirect.vary)
	for (const cookie of redirect.setCookies) headers.append("Set-Cookie", cookie)
	return new Response(null, { status: FOUND, headers })
}

/** True when the Thai LINE channel is configured. The page must not offer what cannot finish. */
function lineConfigured(env: Env): boolean {
	return (
		buildLineProvider({
			clientId: env.LINE_TH_CLIENT_ID,
			clientSecret: env.LINE_TH_CLIENT_SECRET,
		}) !== undefined
	)
}

/**
 * A sign-in page depends on the visitor's country and on the configured providers, so it cannot be
 * cached and its `<html>` carries the facts the island reads. The asset response's policy, frame and
 * type headers are kept, and a non-200 or non-HTML answer is left alone.
 */
function withSignInPageAttributes(request: Request, response: Response, env: Env): Response {
	if (request.method !== "GET" || response.status !== 200) return response
	const contentType = response.headers.get("content-type") ?? ""
	if (!contentType.toLowerCase().includes("text/html")) return response
	// The country comes from the same header as the language redirect. `request.cf` is filled by
	// `wrangler dev` from the machine's real location, so a check would pass in Thailand and fail on
	// a runner abroad; the header is absent in a local run and set by Cloudflare in production.
	const attributes = signInPageAttributes(request.headers.get("cf-ipcountry"), lineConfigured(env))
	const rewritten = new HTMLRewriter()
		.on("html", {
			element(element) {
				for (const [name, value] of Object.entries(attributes)) {
					if (value !== undefined) element.setAttribute(name, value)
				}
			},
		})
		.transform(response)
	// An asset response's headers are immutable, and `HTMLRewriter` keeps the asset's length, which
	// no longer matches the body once an attribute is added. A fresh response keeps the transformed
	// headers (content type, the security policy) and drops the stale ones.
	const headers = new Headers(rewritten.headers)
	headers.delete("content-length")
	headers.delete("etag")
	// The page now depends on the visitor, so no cache may keep one person's answer for another.
	headers.set("Cache-Control", NO_STORE)
	return new Response(rewritten.body, {
		status: rewritten.status,
		statusText: rewritten.statusText,
		headers,
	})
}

/**
 * The auth Worker. Better Auth answers `/api/auth/*`, `/jwks` and `/.well-known/*` first. The person
 * pages are served by the assets binding, but the Worker runs first for them so it can store a
 * Language choice and follow the shared Language rule (ADR 0004): a `?lang=` answer, or an English
 * page whose chosen Language is Thai, is a 302 to the same page, and every other request goes to the
 * assets unchanged, so `_headers` still applies. The hourly cron retries the data Worker's deletion
 * notices that did not get through, purges the old ones and deletes rate-limit counters whose window
 * has long been reused.
 *
 * Static pages get their headers from `dist-site/_headers`; the Worker's own answers carry the same
 * frame and type rules here, because an API answer or a redirect must not be framed either.
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url)
		if (url.pathname === MARKETING_SEND_PATH) {
			return withSecurityHeaders(await handleMarketingSend(request, env))
		}
		if (url.pathname === MARKETING_UNSUBSCRIBE_PATH) {
			return withSecurityHeaders(await handleMarketingUnsubscribe(request, env))
		}
		if (isAuthEndpointPath(url.pathname)) {
			const path = authHandlerPath(url.pathname)
			if (path === url.pathname) {
				return withSecurityHeaders(await createAuth({ env }).handler(request))
			}
			const rewritten = new URL(url)
			rewritten.pathname = path
			return withSecurityHeaders(await createAuth({ env }).handler(new Request(rewritten, request)))
		}
		const redirect = languagePageRedirect({
			method: request.method,
			pathname: url.pathname,
			search: url.search,
			hostname: url.hostname,
			cookie: request.headers.get("cookie"),
			acceptLanguage: request.headers.get("accept-language"),
			country: request.headers.get("cf-ipcountry"),
		})
		if (redirect !== undefined) return withSecurityHeaders(redirectResponse(redirect))
		const response = await env.ASSETS.fetch(request)
		if (SIGN_IN_PAGE_PATHS.includes(url.pathname)) {
			return withSignInPageAttributes(request, response, env)
		}
		return response
	},
	async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
		await retryPendingDeletions({ db: env.DB, data: env.DATA, nowMs: Date.now() })
	},
} satisfies ExportedHandler<Env>
