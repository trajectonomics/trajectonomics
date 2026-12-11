import { type Language, ROOT_LANGUAGE } from "./language/language"

/** The origin the Site is served from, so canonical and `hreflang` links can be absolute. */
export const SITE_ORIGIN = "https://trajectonomics.com"

/** The Site's name: the brand lockup's accessible name and the footer's wordmark. */
export const SITE_NAME = "trajectonomics"

/** The brand as the head names it, capitalised: `og:site_name` and the Structured data's names. */
export const SITE_BRAND_NAME = "Trajectonomics"

/** The CLI's name: the program the Site is about, and the `name` Structured data gives it. */
export const CLI_NAME = "traj"

/** The apple-touch icon's path: the one image the Site publishes of itself. */
export const APPLE_TOUCH_ICON_PATH = "/favicon/apple-touch-icon.png"

/** That icon on the Site's own origin, which is the absolute URL a `logo` must be. */
export const APPLE_TOUCH_ICON_URL = `${SITE_ORIGIN}${APPLE_TOUCH_ICON_PATH}`

/** The demo's as-of date: the date its Baseline is read at, and the start of its time axis. */
export const FI_DEMO_AS_OF = "2026-03-31"

/** The demo's horizon: the date its projection stops at, and the end of its time axis. */
export const FI_DEMO_HORIZON = "2066-03-31"

/**
 * The demo's first-time setup commands, which `tooling/guards/demo-commands.test.ts` checks against
 * the CLI's command tree. The Answer engine file no longer prints them ([ADR 0046]); they stay the
 * fixture the guard reads, the same text in every Language and not copy.
 */
export const FI_DEMO_SETUP_COMMANDS: readonly string[] = Object.freeze([
	"traj init",
	"traj scenario apply --template --as-of 2026-03-31 > base.json",
	"traj scenario apply base --file base.json",
])

/**
 * The demo command the guard checks against the CLI's own `traj fi` examples. A product fixture, the
 * same text in every Language, and not copy.
 */
export const FI_DEMO_COMMAND =
	"traj fi --scenario base --as-of 2026-03-31 --horizon 2066-03-31 --json"

/**
 * The earliest month the demo's survival answer says earned income could stop: the figure it repeats.
 * Derived by running `traj fi` on the template scenario (account rate 0, inflation 0) with a THB 1.2M
 * opening, THB 100k salary and THB 75k spending a month, as-of 2026-03-31 to horizon 2066-03-31 (#903).
 */
export const FI_DEMO_DATE = "2055-04-01"

/**
 * The abridged JSON `traj fi --json` prints for the demo, one line each: the echo of the date it read,
 * the tax status and the answer. A product fixture in the CLI's own field names, not copy.
 */
export const FI_DEMO_OUTPUT: readonly string[] = Object.freeze([
	"{",
	'  "asOf": "2026-03-31",',
	'  "tax": "not_applied",',
	'  "method": "survival",',
	`  "fi": { "reachable": true, "fiDate": "${FI_DEMO_DATE}" }`,
	"}",
])

/**
 * The Docs Portal's mount path on the Site's host: a zone route serves it from the `docs` Worker, so a
 * link on a page is root-relative like any other (ADR 0033). This repository does not build it.
 */
export const DOCS_PATH = "/docs/"

/** The Docs Portal's CLI page, which the product pages no longer link (ADR 0046). */
export const DOCS_CLI_PATH = `${DOCS_PATH}cli/`

/**
 * The Docs Portal's CLI installation page: every install channel, release pinning and uninstall. The
 * Site removed its link with the install window (ADR 0046); the docs still own the page.
 */
export const DOCS_CLI_INSTALL_PATH = `${DOCS_PATH}cli/installation/`

/** The Docs Portal on the Site's origin, for the Answer engine files a reader opens away from the Site. */
export const DOCS_URL = `${SITE_ORIGIN}${DOCS_PATH}`

/** The Docs Portal's CLI page as an absolute URL, which the Answer engine files must not list. */
export const DOCS_CLI_URL = `${SITE_ORIGIN}${DOCS_CLI_PATH}`

/** The Docs Portal's installation page as an absolute URL, which the Answer engine files must not list. */
export const DOCS_CLI_INSTALL_URL = `${SITE_ORIGIN}${DOCS_CLI_INSTALL_PATH}`

/** The Docs Portal's Sitemap, which the Robots file names beside the Site's own. */
export const DOCS_SITEMAP_URL = `${SITE_ORIGIN}${DOCS_PATH}sitemap.xml`

/** The hosted Demo Dashboard's path on the Site: the Dashboard's build, served as static assets (ADR 0031). */
export const DEMO_PATH = "/demo/"

/**
 * The OpenRetire page's one address on the Site: its own build serves it in the resolved Language, and
 * the header and the site's home link it (ADR 0045).
 */
export { OPENRETIRE_PATH } from "./site/openretire"

/**
 * The OpenJot page's one address on the Site: its own build serves it in the resolved Language, and the
 * header links it (ADR 0032).
 */
export const OPENJOT_PATH = "/openjot/"

/**
 * The Sync page's one address on the Site: its own build serves it in the resolved Language, and the
 * header's Apps group links it on every page (ADR 0050).
 */
export const SYNC_PATH = "/sync/"

/**
 * The Platform page's one address on the Site: what each app sends Trajectonomics and why, the
 * platform's parts, and how to self-host the servers (root ADR 0001, #1193).
 */
export const PLATFORM_PATH = "/platform/"

/**
 * The Join page's one address on the Site: where a sync invite link lands, and the page under it only
 * says how to open the link where the secret after `#` stays (#1518). It is indexed nowhere.
 */
export const JOIN_PATH = "/join/"

/**
 * The blog's mount path on the Site's host, served by the `blog` Worker's zone route (ADR 0033).
 * `apps/blog` builds it.
 */
export const BLOG_PATH = "/blog/"

/**
 * The blog's front page in one of the Site's Languages, on the Site's own address: English at the
 * blog's base, and Thai under the Site's `/th/` prefix, so a Thai reader's Blog link stays in Thai
 * (ADR 0047). The Site sends `/th/blog/` on to the blog's `/blog/th/` tree, which blog ADR 0003 builds.
 */
export function blogPathFor(language: Language): string {
	return language === ROOT_LANGUAGE ? BLOG_PATH : `/${language}${BLOG_PATH}`
}

/** The blog's Sitemap, which the Robots file names beside the Site's own. */
export const BLOG_SITEMAP_URL = `${SITE_ORIGIN}${BLOG_PATH}sitemap.xml`

/** The data site's mount path on the Site's host, served by the `data` Worker's zone route (ADR 0033). */
export const DATA_PATH = "/data/"

/**
 * The monorepo the products are built and released from. Issues live at its root, and it is the one
 * repository the header links, because its star is the count that link prints.
 */
export const GITHUB_REPO_URL = "https://github.com/trajectonomics/trajectonomics"

/**
 * The pinned desktop release every download link points at, and the URLs that follow it: the
 * release-page URL, and DESKTOP_ASSET_URLS, the six direct downloads of the release, one per
 * platform and package, each filename stamped with the tag's version. Bump the tag when a newer
 * desktop-v release ships and every URL below follows it.
 */
export const DESKTOP_RELEASE_TAG = "desktop-v0.1.0"

const DESKTOP_VERSION = DESKTOP_RELEASE_TAG.replace(/^desktop-v/, "")

export const DESKTOP_DOWNLOAD_URL = `${GITHUB_REPO_URL}/releases/tag/${DESKTOP_RELEASE_TAG}`

const DESKTOP_ASSET_BASE_URL = `${GITHUB_REPO_URL}/releases/download/${DESKTOP_RELEASE_TAG}`

export const DESKTOP_ASSET_URLS = Object.freeze({
	linuxDeb: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_amd64.deb`,
	linuxAppImage: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_amd64.AppImage`,
	windowsSetup: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_x64-setup.exe`,
	windowsMsi: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_x64_en-US.msi`,
	macAppleSilicon: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_aarch64.dmg`,
	macIntel: `${DESKTOP_ASSET_BASE_URL}/OpenRetire_${DESKTOP_VERSION}_x64.dmg`,
})

/** The customer skills' folder in the monorepo, which the Organisation node still names. */
export const GITHUB_SKILLS_URL = `${GITHUB_REPO_URL}/tree/main/skills/customer`

/** The traj CLI's source folder in the monorepo, which the SoftwareApplication node still names. */
export const GITHUB_CLI_URL = `${GITHUB_REPO_URL}/tree/main/apps/cli`

/** OpenJot's source folder in the monorepo, which the MobileApplication node names as its `sameAs`. */
export const GITHUB_OPENJOT_URL = `${GITHUB_REPO_URL}/tree/main/apps/openjot`

/** The Organisation, for the footer's link. */
export const GITHUB_ORG_URL = "https://github.com/trajectonomics"

/** The customer skills' AGPL-3.0-only licence, which the Structured data still names. */
export const SKILLS_LICENCE_URL = `${GITHUB_REPO_URL}/blob/main/skills/customer/LICENSE`

/** The monorepo's own AGPL-3.0-only licence, every footer's licence link. */
export const LICENCE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`

/** Where a visitor reports a bug: the footer links it, and OpenRetire's disclaimer asks for it. */
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`

/**
 * The owner's Google Search Console token, once the owner pastes one in. While it is `undefined` the
 * page carries no verification meta, because a token this repository invented verifies nothing.
 */
export const GOOGLE_SITE_VERIFICATION_TOKEN: string | undefined = undefined

/** The owner's Bing Webmaster Tools token, under the same rule as the Google one. */
export const BING_SITE_VERIFICATION_TOKEN: string | undefined = undefined

/**
 * One repository the header links: the repository's own name on GitHub, the name a visitor reads,
 * and where its star count goes.
 */
export interface StarRepo {
	readonly repo: string
	readonly name: string
	readonly url: string
}

/**
 * The one repository the header links. The committed star snapshot counts it, and the link prints
 * that count, zero included. Adding a repository is one entry here and a snapshot refresh.
 */
export const STAR_REPOS: readonly StarRepo[] = Object.freeze([
	Object.freeze({
		repo: "trajectonomics",
		name: "trajectonomics/trajectonomics",
		url: GITHUB_REPO_URL,
	}),
])
