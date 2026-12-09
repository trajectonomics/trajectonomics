import { LANGUAGES, type Language, ROOT_LANGUAGE, treePath } from "./languages"
import { lastModifiedOf, POST_TYPES, type PostType } from "./posts"
import type { Product } from "./products"

/**
 * The Products that have a hub page: one page per Product in each Language, listing every Post about
 * it. Adding a hub is one line here, its content in `hub-copy.ts` and its copy in the two Language
 * files, and two route files: `src/pages/<product>/index.astro` and
 * `src/pages/[lang]/<product>/index.astro`. A route names its product as a static folder, because
 * Astro sorts same-shape dynamic routes by their pattern text.
 */
export const HUB_PRODUCTS = Object.freeze(["openjot"] as const satisfies readonly Product[])

/** One hub's Product. */
export type HubProduct = (typeof HUB_PRODUCTS)[number]

/** The address of a hub's page in one Language Tree: `/blog/openjot/`, and `/th/blog/openjot/` in Thai. */
export function hubPath(product: HubProduct, language: Language): string {
	return treePath(language, `/${product}/`)
}

/** One `hreflang` alternate a hub states: a Language, or `x-default`, and the hub's address in it. */
export interface HubAlternate {
	readonly hreflang: Language | "x-default"
	readonly path: string
}

/**
 * The hub in every Language, each reciprocal to the others, with `x-default` on the English address,
 * the way the front page states them.
 */
export function hubAlternates(product: HubProduct): readonly HubAlternate[] {
	const alternates: HubAlternate[] = LANGUAGES.map((language) => ({
		hreflang: language,
		path: hubPath(product, language),
	}))
	alternates.push({ hreflang: "x-default", path: hubPath(product, ROOT_LANGUAGE) })
	return Object.freeze(alternates.map((alternate) => Object.freeze(alternate)))
}

/** The facts of a Post a hub reads: its Post Type, the Products it is about, its Languages and dates. */
export interface HubPostFacts {
	readonly type: PostType
	readonly products: readonly Product[]
	readonly languages: readonly Language[]
	readonly publishedOn: Date
	readonly updatedOn?: Date | undefined
}

/**
 * The Posts a hub lists in one Language: the ones about its Product that are written in that
 * Language, in the order they are given (the blog's order is newest first).
 */
export function hubPostsOf<T extends HubPostFacts>(
	posts: readonly T[],
	product: HubProduct,
	language: Language,
): readonly T[] {
	return Object.freeze(
		posts.filter((post) => post.products.includes(product) && post.languages.includes(language)),
	)
}

/** The Posts of one Post Type, in the order the list gives them. */
export interface HubGroup<T extends { readonly type: PostType }> {
	readonly type: PostType
	readonly posts: readonly T[]
}

/**
 * The Posts of a list grouped by Post Type, in the front page's order of Post Types. A Post Type
 * with no Post in the list is left out, so a hub never shows an empty heading.
 */
export function groupByType<T extends { readonly type: PostType }>(
	posts: readonly T[],
): readonly HubGroup<T>[] {
	return Object.freeze(
		POST_TYPES.flatMap((type) => {
			const group = posts.filter((post) => post.type === type)
			return group.length === 0 ? [] : [Object.freeze({ type, posts: Object.freeze(group) })]
		}),
	)
}

/**
 * The last edit of the newest of some Posts: a hub's sitemap entry states it. `undefined` when the
 * list is empty, and the sitemap then states no date.
 */
export function newestEditOf(
	posts: readonly Pick<HubPostFacts, "publishedOn" | "updatedOn">[],
): Date | undefined {
	return posts.reduce<Date | undefined>((latest, post) => {
		const edit = lastModifiedOf(post)
		return latest === undefined || edit > latest ? edit : latest
	}, undefined)
}

/**
 * The first hub Product a Post is about, in the hubs' order: the product whose hub its page's trail
 * names. `undefined` for a general Post, or one about a Product with no hub.
 */
export function hubOf(post: Pick<HubPostFacts, "products">): HubProduct | undefined {
	return HUB_PRODUCTS.find((product) => post.products.includes(product))
}
