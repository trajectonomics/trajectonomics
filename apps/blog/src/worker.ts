import { FRONT_PAGE_VARY, isBlogFrontPage, languageChoiceResponse } from "./lib/language-choice"
import { oldHostRedirect } from "./lib/redirect"

/** The Assets binding wrangler serves `./dist` through, under the blog's `/blog/` base. */
interface Env {
	readonly ASSETS: { fetch(request: Request): Promise<Response> }
}

/**
 * The blog Worker. The old host redirects first. A request under `/blog` carrying a Language choice,
 * or the front page a reader whose signals choose another Language opens, gets the redirect that
 * stores or follows the shared choice (ADR 0005, ADR 0006). Every other request is forwarded to the
 * assets unchanged, so a page, a file and the Not-found Page answer exactly as they did; the front
 * page's own answer names the signals it depends on, so no cache hands one Language to another.
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const redirect = oldHostRedirect(request) ?? languageChoiceResponse(request)
		if (redirect !== undefined) return redirect
		const response = await env.ASSETS.fetch(request)
		if (!isBlogFrontPage(new URL(request.url).pathname)) return response
		const headers = new Headers(response.headers)
		headers.set("Vary", FRONT_PAGE_VARY)
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		})
	},
}
