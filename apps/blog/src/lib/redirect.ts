import { PREFIXED_LANGUAGES, treePath } from "./languages"
import { movedPostTarget } from "./moved-posts"
import { BLOG_BASE, SITE_ORIGIN } from "./site"

/** The host the blog moved from on 2026-11-27; it answers with a permanent redirect. */
export const OLD_BLOG_HOST = "blog.trajectonomics.com"

/** The host the Site and the blog are served on, without the scheme. */
const SITE_HOST = new URL(SITE_ORIGIN).hostname

/** Whether a request is a GET or HEAD, the only methods a permanent redirect answers. */
function isRead(request: Request): boolean {
	return request.method === "GET" || request.method === "HEAD"
}

/** A 301, the permanent redirect, to a location on the Site. */
function permanent(location: string): Response {
	return new Response(null, { status: 301, headers: { location } })
}

/** The part of a pathname under a prefix, with the prefix itself read as `/`; undefined outside it. */
function restUnder(pathname: string, prefix: string): string | undefined {
	if (pathname === prefix) return "/"
	return pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : undefined
}

/** Adds the trailing slash to a page path (one whose last segment has no extension) so a 301 takes one hop. */
function slashedPagePath(path: string): string {
	if (path.endsWith("/")) return path
	const last = path.slice(path.lastIndexOf("/") + 1)
	return last.includes(".") ? path : `${path}/`
}

/** The final address of a public path: the moved Post's current one, or the canonical slashed path. */
function finalAddress(path: string): string {
	return movedPostTarget(path) ?? slashedPagePath(path)
}

/**
 * The public path an old-host address moves to. A prefixed tree's address (`/th/...`, `/blog/th/...`)
 * goes straight to its `/<language>/blog/...`; every other address keeps the blog's base.
 */
function movedBlogPath(pathname: string): string {
	for (const language of PREFIXED_LANGUAGES) {
		const rest =
			restUnder(pathname, `/${language}`) ?? restUnder(pathname, `${BLOG_BASE}/${language}`)
		if (rest !== undefined) return finalAddress(treePath(language, rest))
	}
	const path =
		pathname === BLOG_BASE || pathname.startsWith(`${BLOG_BASE}/`)
			? pathname
			: `${BLOG_BASE}${pathname}`
	return finalAddress(path)
}

/**
 * The absolute URL of the same page on the Site, or `undefined` when the URL is on another host. A
 * moved Post goes straight to its current address, so an old link takes one redirect, not two.
 */
export function movedBlogUrl(url: URL): string | undefined {
	if (url.hostname !== OLD_BLOG_HOST) return undefined
	return `${SITE_ORIGIN}${movedBlogPath(url.pathname)}${url.search}`
}

/**
 * The permanent redirect of an old-host GET or HEAD, or `undefined` when the request is served as
 * before: another host keeps serving, and a method other than GET or HEAD is left to the assets.
 */
export function oldHostRedirect(request: Request): Response | undefined {
	if (!isRead(request)) return undefined
	const location = movedBlogUrl(new URL(request.url))
	if (location === undefined) return undefined
	return permanent(location)
}

/**
 * The permanent redirect of a GET or HEAD for `/blog/<language>/...`, the address the Thai tree had
 * before ADR 0009, to its `/<language>/blog/...` address in one hop. A query string is kept.
 */
export function oldLanguageTreeRedirect(request: Request): Response | undefined {
	if (!isRead(request)) return undefined
	const url = new URL(request.url)
	if (url.hostname !== SITE_HOST) return undefined
	for (const language of PREFIXED_LANGUAGES) {
		const rest = restUnder(url.pathname, `${BLOG_BASE}/${language}`)
		if (rest !== undefined) {
			return permanent(`${finalAddress(treePath(language, rest))}${url.search}`)
		}
	}
	return undefined
}

/**
 * The permanent redirect of a GET or HEAD to a moved Post's former address, in any Language Tree, to
 * its current address. Workers Static Assets reads `_redirects` only under the blog's base, so the
 * Worker answers the prefixed trees itself. A query string is kept.
 */
export function movedPostRedirect(request: Request): Response | undefined {
	if (!isRead(request)) return undefined
	const url = new URL(request.url)
	if (url.hostname !== SITE_HOST) return undefined
	const target = movedPostTarget(url.pathname)
	return target === undefined ? undefined : permanent(`${target}${url.search}`)
}
