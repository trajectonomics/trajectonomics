import { languageChoiceResponse } from "./lib/language-choice"
import { oldHostRedirect } from "./lib/redirect"

/** The Assets binding wrangler serves `./dist` through, under the blog's `/blog/` base. */
interface Env {
	readonly ASSETS: { fetch(request: Request): Promise<Response> }
}

/**
 * The blog Worker. The old host redirects first. A request under `/blog` carrying a Language choice,
 * or the English front page a reader whose cookie names another Language opens, gets the redirect
 * that stores or follows the shared choice (ADR 0005). Every other request is forwarded to the
 * assets unchanged, so a page, a file and the Not-found Page answer exactly as they did.
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		return oldHostRedirect(request) ?? languageChoiceResponse(request) ?? env.ASSETS.fetch(request)
	},
}
