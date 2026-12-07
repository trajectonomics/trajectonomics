import { LANGUAGES, treePath } from "./languages"
import { type PostType, postPath } from "./posts"

/** A Post whose type or slug changed, so its address moved to another folder or another slug. */
export interface MovedPost {
	/** The Post's current slug. */
	readonly slug: string
	readonly from: PostType
	readonly to: PostType
	/** The slug before a rename; omitted when the Post kept its slug. */
	readonly fromSlug?: string
}

/**
 * Every Post that changed type or slug after it was published, in chronological order. Its old
 * addresses keep answering with a permanent redirect to its current address in every Language Tree,
 * so no link anyone shared breaks. Append a line here when a Post's `type` or `slug` changes; never
 * remove one.
 */
export const MOVED_POSTS: readonly MovedPost[] = Object.freeze([
	// 2026-11-28: the Post Types grew from compare, guide and news to five.
	Object.freeze({ slug: "ai-model-tier-breakdown", from: "guide", to: "compare" }),
	Object.freeze({ slug: "ai-subscription-by-budget", from: "guide", to: "compare" }),
	Object.freeze({ slug: "ai-subscribe-1000-baht", from: "guide", to: "compare" }),
	Object.freeze({ slug: "one-answer-every-time", from: "guide", to: "essay" }),
	Object.freeze({ slug: "review-proof-not-code", from: "guide", to: "essay" }),
	Object.freeze({ slug: "software-factory", from: "guide", to: "essay" }),
	Object.freeze({ slug: "software-factory-7-things", from: "guide", to: "essay" }),
	// 2026-12-07: MooJot was renamed OpenJot, and its install guide took the new name.
	Object.freeze({
		slug: "install-openjot-on-android",
		from: "guide",
		to: "guide",
		fromSlug: "install-moojot-on-android",
	}),
])

/** One permanent redirect from an old public path to the new one. */
export interface Redirect {
	readonly from: string
	readonly to: string
}

/** One address of a Post: its slug and its Post Type. */
interface Address {
	readonly slug: string
	readonly type: PostType
}

/** A former address and the current address it answers with. */
interface Resolved {
	readonly source: Address
	readonly target: Address
}

function addressKey(address: Address): string {
	return `${address.type}/${address.slug}`
}

/**
 * Collapses a chronological move history per Post into every former address -> the current one. A
 * Post is tracked by the slug it had when it first moved, so a rename keeps its earlier addresses.
 */
function resolvedMoves(moved: readonly MovedPost[]): readonly Resolved[] {
	const postOf = new Map<string, string>()
	const history = new Map<
		string,
		{ addresses: Map<string, Address>; current: Address | undefined }
	>()
	for (const move of moved) {
		const formerSlug = move.fromSlug ?? move.slug
		const post = postOf.get(formerSlug) ?? formerSlug
		postOf.set(move.slug, post)
		const entry = history.get(post) ?? { addresses: new Map(), current: undefined }
		const from = Object.freeze({ slug: formerSlug, type: move.from })
		const to = Object.freeze({ slug: move.slug, type: move.to })
		entry.addresses.set(addressKey(from), from)
		entry.addresses.set(addressKey(to), to)
		entry.current = to
		history.set(post, entry)
	}
	return [...history.values()].flatMap(({ addresses, current }) =>
		[...addresses.values()]
			.filter((source) => current !== undefined && addressKey(source) !== addressKey(current))
			.map((source) => Object.freeze({ source, target: current as Address })),
	)
}

/**
 * The redirects the moved Posts need: in every Language Tree, every former address (with and
 * without its trailing slash) points straight to the Post's current address.
 */
export function movedPostRedirects(moved: readonly MovedPost[]): readonly Redirect[] {
	return Object.freeze(
		resolvedMoves(moved).flatMap((post) =>
			LANGUAGES.flatMap((language) => {
				const from = treePath(language, postPath(post.source))
				const to = treePath(language, postPath(post.target))
				return [Object.freeze({ from, to }), Object.freeze({ from: from.replace(/\/$/, ""), to })]
			}),
		),
	)
}

/**
 * The `_redirects` file Workers Static Assets reads from the build root. Its paths are public paths,
 * with the blog's base, because `assets.base_path` does not strip it from them.
 */
export function redirectsFile(redirects: readonly Redirect[]): string {
	return redirects.map((redirect) => `${redirect.from} ${redirect.to} 301\n`).join("")
}

/** The current address of a moved Post, keyed by a former address with its trailing slash removed. */
const MOVED_TARGETS: ReadonlyMap<string, string> = new Map(
	movedPostRedirects(MOVED_POSTS).map((redirect) => [
		redirect.from.replace(/\/$/, ""),
		redirect.to,
	]),
)

/**
 * The address a public path moved to, or `undefined` when no moved Post was at it. The answer is the
 * final address, so a former address reaches it in one redirect.
 */
export function movedPostTarget(pathname: string): string | undefined {
	return MOVED_TARGETS.get(pathname.replace(/\/$/, ""))
}
