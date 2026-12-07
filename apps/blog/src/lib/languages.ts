import type { Language } from "@trajectonomics/language"
import { BLOG_BASE, SITE_HOME_PATH } from "./site"

export type { Language }

/**
 * Every Language the blog knows. Two things use the list, and they are kept apart:
 *
 * - the Interface Language, the Language the Shell and the page's labels are read in. Each one has a
 *   Language Tree: English at the blog's base (`/blog/`), every other Language under its own prefix
 *   (`/th/blog/`, ADR 0009). Every Post has a page in every tree, so adding an Interface Language
 *   costs one Dictionary.
 * - a Post Language, a Language a Post is written in: one Translation, one Markdown file. A Post has
 *   only the Translations someone wrote, so most Posts are not in every Language.
 */
export const LANGUAGES: readonly Language[] = Object.freeze(["en", "th"] as const)

/** The Language of the root tree, and the Translation a page falls back to first. */
export const ROOT_LANGUAGE: Language = "en"

/** Whether a string names a Language the blog knows. */
export function isLanguage(value: string): value is Language {
	return LANGUAGES.some((language) => language === value)
}

/** Every Interface Language but the root: the trees that live under a prefix. */
export const PREFIXED_LANGUAGES: readonly Language[] = Object.freeze(
	LANGUAGES.filter((language) => language !== ROOT_LANGUAGE),
)

/**
 * The public address of a page in a Language Tree. The root tree sits at the blog's base (`/blog`),
 * every prefixed tree at `/<language>/blog` (ADR 0009). The route itself stays relative to the
 * base, so `path` is `/` for the front.
 */
export function treePath(language: Language, path: string): string {
	if (!path.startsWith("/")) {
		throw new Error(`treePath: "${path}" is not an absolute path`)
	}
	return language === ROOT_LANGUAGE ? `${BLOG_BASE}${path}` : `/${language}${BLOG_BASE}${path}`
}

/**
 * The Language Tree a built file belongs to, read from its first segment. Its input is a build path
 * (`th/guides/a/index.html`), because Astro builds every tree under `dist/` with the base stripped.
 */
export function treeOf(path: string): Language {
	const first = path.replace(/^\//, "").split("/")[0] ?? ""
	return isLanguage(first) && first !== ROOT_LANGUAGE ? first : ROOT_LANGUAGE
}

/** The Site Home a Language Tree's pages link to: `/` in English, `/<language>/` otherwise. */
export function siteHomeOf(language: Language): string {
	return language === ROOT_LANGUAGE ? SITE_HOME_PATH : `/${language}/`
}

/**
 * The build path, relative to `dist/`, of a public path under the blog: `""` for the English front,
 * `guides/a/` for an English page, `th/` and `th/guides/a/` for a prefixed tree. `undefined` for a
 * path outside the blog. Both `/blog/...` and `/<language>/blog/...` are read.
 */
export function buildPathOf(pathname: string): string | undefined {
	if (pathname === BLOG_BASE) return ""
	if (pathname.startsWith(`${BLOG_BASE}/`)) return pathname.slice(BLOG_BASE.length + 1)
	for (const language of PREFIXED_LANGUAGES) {
		const prefix = `/${language}${BLOG_BASE}`
		if (pathname === prefix) return `${language}/`
		if (pathname.startsWith(`${prefix}/`)) return `${language}/${pathname.slice(prefix.length + 1)}`
	}
	return undefined
}

/**
 * The Translation a page shows: the Interface Language when the Post is written in it, else
 * English, else the first Post Language in the blog's order. `available` must not be empty.
 */
export function chooseTranslation(
	available: readonly Language[],
	interfaceLanguage: Language,
): Language {
	if (available.includes(interfaceLanguage)) return interfaceLanguage
	if (available.includes(ROOT_LANGUAGE)) return ROOT_LANGUAGE
	const first = LANGUAGES.find((language) => available.includes(language))
	if (first === undefined) {
		throw new Error("chooseTranslation: a Post has no Translation")
	}
	return first
}

/** A list of Languages in the blog's order, each once. */
export function inBlogOrder(languages: Iterable<Language>): readonly Language[] {
	const set = new Set(languages)
	return Object.freeze(LANGUAGES.filter((language) => set.has(language)))
}

/** One value per Language, such as the address of the same page in every tree. */
export function perLanguage<T>(value: (language: Language) => T): Readonly<Record<Language, T>> {
	const entries = LANGUAGES.map((language) => [language, value(language)] as const)
	return Object.freeze(Object.fromEntries(entries) as Record<Language, T>)
}
