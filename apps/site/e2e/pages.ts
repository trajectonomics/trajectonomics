import { expect, type Page } from "@playwright/test"
import { SITE_THEME } from "../src/lib/design/shipped-themes"
import type { Language } from "../src/lib/language/language"

/**
 * What a check reaches through `./pages`: the page it judges, and the way a visitor opens one.
 * Interaction helpers live in `./controls`; only the page-opening pair is re-exported, because
 * every check opens a page through it.
 */
export { openPage, visit } from "./visit"

/** One page the browser checks judge, and the status its real response must have. */
export interface PageUnderTest {
	readonly path: string
	readonly language: Language
	readonly name: string
	readonly status: number
	/** The Language the visitor stored before the page opened, or `null` when they stored none. */
	readonly storedChoice: Language | null
}

/** The organisation's home at the Site's one address in each Language, and the real Not-found response. */
export const PAGES: readonly PageUnderTest[] = Object.freeze([
	{ path: "/", language: "en", name: "English home", status: 200, storedChoice: null },
	{ path: "/", language: "th", name: "Thai home", status: 200, storedChoice: "th" },
	{
		path: "/no-such-path/",
		language: "en",
		name: "Not-found page",
		status: 404,
		storedChoice: null,
	},
])

/** OpenRetire's one address in each Language: the product home, judged by the same generic checks. */
export const OPENRETIRE_PAGES: readonly PageUnderTest[] = Object.freeze([
	{
		path: "/openretire/",
		language: "en",
		name: "English OpenRetire page",
		status: 200,
		storedChoice: null,
	},
	{
		path: "/openretire/",
		language: "th",
		name: "Thai OpenRetire page",
		status: 200,
		storedChoice: "th",
	},
])

/** OpenJot's one address in each Language: a page like the home, judged by the same generic checks. */
export const OPENJOT_PAGES: readonly PageUnderTest[] = Object.freeze([
	{
		path: "/openjot/",
		language: "en",
		name: "English OpenJot page",
		status: 200,
		storedChoice: null,
	},
	{ path: "/openjot/", language: "th", name: "Thai OpenJot page", status: 200, storedChoice: "th" },
])

/** The Sync page's one address in each Language, judged by the same generic checks. */
export const SYNC_PAGES: readonly PageUnderTest[] = Object.freeze([
	{ path: "/sync/", language: "en", name: "English Sync page", status: 200, storedChoice: null },
	{ path: "/sync/", language: "th", name: "Thai Sync page", status: 200, storedChoice: "th" },
])

/** The Platform page's one address in each Language, judged by the same generic checks. */
export const PLATFORM_PAGES: readonly PageUnderTest[] = Object.freeze([
	{
		path: "/platform/",
		language: "en",
		name: "English Platform page",
		status: 200,
		storedChoice: null,
	},
	{
		path: "/platform/",
		language: "th",
		name: "Thai Platform page",
		status: 200,
		storedChoice: "th",
	},
])

/** Every page the generic checks judge: the organisation home, OpenRetire, OpenJot, Sync, Platform and the miss. */
export const PAGES_UNDER_TEST: readonly PageUnderTest[] = Object.freeze([
	...PAGES,
	...OPENRETIRE_PAGES,
	...OPENJOT_PAGES,
	...SYNC_PAGES,
	...PLATFORM_PAGES,
])

/**
 * The device scheme every check sets before navigation: dark, the opposite of what the Site paints,
 * so every check also proves the Site ignores the device. The Site ships the cream light Theme to
 * every device and every build; a check about a light device sets `colorScheme: "light"` itself ([ADR 0048](../docs/adr/0048-the-site-ships-a-warm-cream-light-theme.md)).
 */
export const DEVICE_SCHEME = "dark" as const

/**
 * The OpenRetire page of one Language: the product home the hero, live window, Features and install
 * CTA checks judge. The organisation home keeps its own minimal flow (`org-home.e2e.ts`).
 */
export function homeOf(language: Language): PageUnderTest {
	const home = OPENRETIRE_PAGES.find((underTest) => underTest.language === language)
	if (home === undefined) throw new Error(`the Site has no ${language} OpenRetire page`)
	return home
}

/** The organisation's home of one Language, for the checks that judge the page at `/`. */
export function orgHomeOf(language: Language): PageUnderTest {
	const home = PAGES.find(
		(underTest) => underTest.language === language && underTest.status === 200,
	)
	if (home === undefined) throw new Error(`the Site has no ${language} home`)
	return home
}

/** Assert the page painted the Theme every build ships, whatever the device asked for. */
export async function expectShippedTheme(page: Page): Promise<void> {
	await expect(page.locator("html")).toHaveAttribute("data-theme", SITE_THEME)
}
