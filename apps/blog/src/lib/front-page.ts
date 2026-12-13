import type { Language } from "./languages"

/** One front-page entry as the featured pick reads it: the Post's Languages. */
export interface FeaturedEntry {
	readonly post: { readonly languages: readonly Language[] }
}

/** The front page's featured entry and every other entry, in the order given. */
export interface FrontPageSplit<T> {
	/** The newest entry written in the tree's Language, else the newest overall; undefined when empty. */
	readonly featured: T | undefined
	/** Every entry but the featured one, in the order given. */
	readonly rest: readonly T[]
}

/**
 * The featured entry of a front-page list in one Language: the newest Post written in that
 * Language, so the first screen is readable in the reader's Language; with no Post in it, the
 * newest overall. The rest keeps every other entry in order.
 */
export function featuredAndRest<T extends FeaturedEntry>(
	entries: readonly T[],
	language: Language,
): FrontPageSplit<T> {
	const featured = entries.find((entry) => entry.post.languages.includes(language)) ?? entries[0]
	return Object.freeze({
		featured,
		rest: Object.freeze(entries.filter((entry) => entry !== featured)),
	})
}
