import type { APIRoute } from "astro"
import { postPagePath, readPosts } from "../content/read-posts"
import { HUB_PRODUCTS, hubAlternates, hubPath, hubPostsOf, newestEditOf } from "../lib/hubs"
import { chooseTranslation, LANGUAGES, ROOT_LANGUAGE, treePath } from "../lib/languages"
import { lastModifiedOf } from "../lib/posts"
import { BLOG_PATH, SITE_ORIGIN } from "../lib/site"
import { type SitemapEntry, sitemapXml } from "../lib/sitemap"

/**
 * Every tree's front page, each product's hub in each Language, and every Post in each Language it
 * is written in. A page that falls back to another Translation is not listed: its canonical is the
 * native page. Each address states its last edit, and a front page or a hub states the newest edit
 * of the Posts it lists.
 */
export const GET: APIRoute = async () => {
	const posts = await readPosts()
	const newest = posts.reduce<Date | undefined>(
		(latest, post) =>
			latest === undefined || lastModifiedOf(post) > latest ? lastModifiedOf(post) : latest,
		undefined,
	)
	const frontAlternates = [
		...LANGUAGES.map((language) => ({ hreflang: language, path: treePath(language, BLOG_PATH) })),
		{ hreflang: "x-default", path: treePath(ROOT_LANGUAGE, BLOG_PATH) },
	]
	const fronts: SitemapEntry[] = LANGUAGES.map((language) => ({
		path: treePath(language, BLOG_PATH),
		lastModified: newest,
		alternates: frontAlternates,
	}))
	const hubs: SitemapEntry[] = HUB_PRODUCTS.flatMap((product) =>
		LANGUAGES.map((language) => ({
			path: hubPath(product, language),
			lastModified: newestEditOf(hubPostsOf(posts, product, language)),
			alternates: hubAlternates(product),
		})),
	)
	const postEntries: SitemapEntry[] = posts.flatMap((post) => {
		const alternates = [
			...post.languages.map((language) => ({
				hreflang: language,
				path: postPagePath(post, language),
			})),
			{
				hreflang: "x-default",
				path: postPagePath(post, chooseTranslation(post.languages, ROOT_LANGUAGE)),
			},
		]
		return post.languages.map((language) => ({
			path: postPagePath(post, language),
			lastModified: lastModifiedOf(post),
			alternates,
		}))
	})
	return new Response(sitemapXml(SITE_ORIGIN, [...fronts, ...hubs, ...postEntries]), {
		headers: { "content-type": "application/xml; charset=utf-8" },
	})
}
