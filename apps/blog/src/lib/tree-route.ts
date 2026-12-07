import { buildPathOf, type Language, PREFIXED_LANGUAGES } from "./languages"
import { BLOG_BASE } from "./site"

/** The prefixed Language Tree a public path under `/<language>/blog` belongs to, if any. */
function prefixedTreeOf(pathname: string): Language | undefined {
	return PREFIXED_LANGUAGES.find(
		(language) =>
			pathname === `/${language}${BLOG_BASE}` || pathname.startsWith(`/${language}${BLOG_BASE}/`),
	)
}

/**
 * The request the assets answer for a prefixed tree's address: the same page at its build path under
 * `assets.base_path`, such as `/blog/th/guides/a/` for `/th/blog/guides/a/`. `undefined` for any
 * other address, which the assets answer as they are.
 */
export function assetRequestOf(request: Request): Request | undefined {
	const url = new URL(request.url)
	if (prefixedTreeOf(url.pathname) === undefined) return undefined
	url.pathname = `${BLOG_BASE}/${buildPathOf(url.pathname)}`
	// `manual` keeps the assets' 307 trailing-slash redirect intact so `publicResponseOf` rewrites
	// its `Location` to `/th/blog/...` instead of following it inside the Worker and serving 200 on
	// the non-canonical path.
	return new Request(url, {
		method: request.method,
		headers: request.headers,
		redirect: "manual",
	})
}

/**
 * The assets' answer with a redirect's `Location` moved back to the public address. Without it a
 * trailing-slash redirect would send the reader to `/blog/th/...`, the retired address.
 */
export function publicResponseOf(response: Response, assetUrl: string): Response {
	const location = response.headers.get("location")
	if (location === null) return response
	const target = new URL(location, assetUrl)
	const language = PREFIXED_LANGUAGES.find(
		(entry) =>
			target.pathname === `${BLOG_BASE}/${entry}` ||
			target.pathname.startsWith(`${BLOG_BASE}/${entry}/`),
	)
	if (language === undefined) return response
	const headers = new Headers(response.headers)
	const rest = target.pathname.slice(`${BLOG_BASE}/${language}`.length)
	headers.set("location", `/${language}${BLOG_BASE}${rest}${target.search}`)
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	})
}
