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

/**
 * The monorepo's raw path to the customer skills it publishes on its default branch, which a coding
 * agent reads with nothing installed: no skills CLI, no Node version, no clone.
 */
const SKILLS_RAW_PATH =
	"https://raw.githubusercontent.com/trajectonomics/trajectonomics/main/skills/customer/skills"

/** The Onboarding skill's published file: the one the prompt names, so the path and the prompt agree. */
export const ONBOARDING_SKILL_URL = `${SKILLS_RAW_PATH}/traj-onboarding/SKILL.md`

/**
 * The prompt the Site shows: one sentence the visitor pastes into a coding agent, which then reads the
 * Onboarding skill and sets the machine up itself. It is one value, the same text in every Language,
 * a fixture no edit may change silently, and it prints no command.
 */
export const INSTALL_PROMPT = `Set up traj: read ${ONBOARDING_SKILL_URL} and follow it.`

/** The demo's as-of date: the date its Baseline is read at, and the start of its time axis. */
export const FI_DEMO_AS_OF = "2026-03-31"

/** The demo's horizon: the date its projection stops at, and the end of its time axis. */
export const FI_DEMO_HORIZON = "2066-03-31"

/**
 * The commands the Answer engine file shows the agent running before the demo command: a fresh `traj`
 * has no ledger and no Scenario, so the example first writes the CLI's own template to `base.json`,
 * fills it with the user's numbers, and applies it as the `base` Scenario the demo command reads.
 * `--as-of` pre-fills the document from the ledger's Baseline at the demo's as-of date, so the plan
 * names the user's own accounts. The balance itself goes in the ledger. A product fixture, the same
 * text in every Language, and not copy.
 */
export const FI_DEMO_SETUP_COMMANDS: readonly string[] = Object.freeze([
	"traj init",
	"traj scenario apply --template --as-of 2026-03-31 > base.json",
	"traj scenario apply base --file base.json",
])

/**
 * The command the Answer engine file shows the agent running, taken from the CLI's own `traj fi`
 * examples. A product fixture, the same text in every Language, and not copy.
 */
export const FI_DEMO_COMMAND =
	"traj fi --scenario base --as-of 2026-03-31 --horizon 2066-03-31 --json"

/** The earliest month the demo's survival answer says earned income could stop: the figure it repeats. */
export const FI_DEMO_DATE = "2041-08-01"

/**
 * The abridged JSON `traj fi --json` prints for the demo, one line each: the echo of the date it read,
 * the tax status and the answer, which the Answer engine file carries. A product fixture in the CLI's
 * own field names, not copy.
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

/** The Docs Portal's CLI page, the CLI docs link in the footer. */
export const DOCS_CLI_PATH = `${DOCS_PATH}cli/`

/**
 * The Docs Portal's CLI installation page: every install channel, release pinning and uninstall. It is the
 * way out under the prompt, for the visitor the skills CLI cannot reach (ADR 0015).
 */
export const DOCS_CLI_INSTALL_PATH = `${DOCS_PATH}cli/installation/`

/** The Docs Portal on the Site's origin, for the Answer engine files a reader opens away from the Site. */
export const DOCS_URL = `${SITE_ORIGIN}${DOCS_PATH}`

/** The Docs Portal's CLI page as an absolute URL, for the Answer engine files. */
export const DOCS_CLI_URL = `${SITE_ORIGIN}${DOCS_CLI_PATH}`

/** The Docs Portal's installation page as an absolute URL, for the Answer engine files. */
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
 * The Sync page's one address on the Site: its own build serves it in the resolved Language. Nothing
 * links it yet, so the home's visual snapshots do not move (#971).
 */
export const SYNC_PATH = "/sync/"

/**
 * The Platform page's one address on the Site: what each app sends Trajectonomics and why, the
 * platform's parts, and how to self-host the servers (root ADR 0001, #1193).
 */
export const PLATFORM_PATH = "/platform/"

/**
 * The blog's mount path on the Site's host, served by the `blog` Worker's zone route (ADR 0033).
 * `apps/blog` builds it.
 */
export const BLOG_PATH = "/blog/"

/**
 * The blog's front page in one of the Site's Languages. The blog builds a Language Tree per
 * Language it speaks, English at its base and every other Language under its prefix, so a Thai
 * reader's Blog link stays in Thai instead of landing on the English tree (blog ADR 0003).
 */
export function blogPathFor(language: Language): string {
	return language === ROOT_LANGUAGE ? BLOG_PATH : `${BLOG_PATH}${language}/`
}

/** The blog's Sitemap, which the Robots file names beside the Site's own. */
export const BLOG_SITEMAP_URL = `${SITE_ORIGIN}${BLOG_PATH}sitemap.xml`

/** The data site's mount path on the Site's host, served by the `data` Worker's zone route (ADR 0033). */
export const DATA_PATH = "/data/"

/**
 * The monorepo the CLI is built and released from. Issues and releases live at its root, and it is the
 * one repository the header links, because its star is the count that link prints.
 */
export const GITHUB_REPO_URL = "https://github.com/trajectonomics/trajectonomics"

/** The customer skills' folder in the monorepo, the footer's own link. */
export const GITHUB_SKILLS_URL = `${GITHUB_REPO_URL}/tree/main/skills/customer`

/** The traj CLI's source folder in the monorepo. */
export const GITHUB_CLI_URL = `${GITHUB_REPO_URL}/tree/main/apps/cli`

/** The CLI's issue tracker, where the disclaimer sends a visitor who finds a bug. */
export const GITHUB_CLI_ISSUES_URL = `${GITHUB_REPO_URL}/issues`

/** The CLI's releases page: every version and its notes, tagged cli-vX.Y.Z. */
export const GITHUB_CLI_RELEASES_URL = `${GITHUB_REPO_URL}/releases`

/** The Organisation, for the footer's link. */
export const GITHUB_ORG_URL = "https://github.com/trajectonomics"

/** The customer skills' AGPL-3.0-only licence, the product footer's licence link. */
export const SKILLS_LICENCE_URL = `${GITHUB_REPO_URL}/blob/main/skills/customer/LICENSE`

/** The monorepo's own AGPL-3.0-only licence, the organisation footer's licence link. */
export const LICENCE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`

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
