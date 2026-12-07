import {
	FRONT_PAGE_VARY,
	isBlogFrontPage,
	languageChoiceResponse,
	treeFrontSlashResponse,
} from "./lib/language-choice"
import { movedPostRedirect, oldHostRedirect, oldLanguageTreeRedirect } from "./lib/redirect"
import { assetRequestOf, publicResponseOf } from "./lib/tree-route"

/** The Assets binding wrangler serves `./dist` through, under the blog's `/blog/` base. */
interface Env {
	readonly ASSETS: { fetch(request: Request): Promise<Response> }
}

/**
 * The blog Worker. The old host redirects first, then the retired and moved addresses. A request
 * under `/blog` or `/<language>/blog` carrying a Language choice, or the front page a reader whose
 * signals choose another Language opens, gets the redirect that stores or follows the shared choice
 * (ADR 0005, ADR 0006). A prefixed tree's address is answered by its build path, and every other
 * request is forwarded to the assets unchanged, so a page, a file and the Not-found Page answer
 * exactly as they did; the front page's own answer names the signals it depends on, so no cache hands
 * one Language to another.
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const redirect =
			oldHostRedirect(request) ??
			oldLanguageTreeRedirect(request) ??
			movedPostRedirect(request) ??
			languageChoiceResponse(request) ??
			treeFrontSlashResponse(request)
		if (redirect !== undefined) return redirect
		const treeRequest = assetRequestOf(request)
		if (treeRequest !== undefined) {
			return publicResponseOf(await env.ASSETS.fetch(treeRequest), treeRequest.url)
		}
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
