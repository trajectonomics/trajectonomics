import type { Language } from "../language/language"
import { blogPathFor, OPENJOT_PATH, SITE_ORIGIN } from "../site"

/** The Site's OpenJot address, and the app facts the page shares across Languages (ADR 0032). */
export { OPENJOT_PATH }

/** The banking apps whose slips the app reads: proper names, the same in every Language. */
export const OPENJOT_SUPPORTED_APPS: readonly string[] = Object.freeze([
	"K PLUS",
	"SCB EASY",
	"Krungthai NEXT",
	"MAKE",
	"TrueMoney",
	"Dime!",
])

/** That address on the Site's own origin: every canonical, `og:url` and Sitemap entry names it. */
export const ABSOLUTE_OPENJOT_URL = `https://trajectonomics.com${OPENJOT_PATH}`

/**
 * Where the closed-test sign-up form posts: the OpenJot Worker's endpoint, which stores the email in
 * D1 and redirects back to a CSS :target message on the page.
 */
export const OPENJOT_TESTERS_URL = `${OPENJOT_PATH}api/testers`

/**
 * The Google Group the Play Developer API reads its testers from: the thank-you state links it so a
 * tester joins it themselves, because the API manages testers only as a Google Group (ADR 0040).
 */
export const OPENJOT_TESTER_GROUP_URL = "https://groups.google.com/g/open-jot-close-test"

/** The Play testing opt-in a joined tester opens to become a tester and install the build. */
export const OPENJOT_TESTER_OPT_IN_URL =
	"https://play.google.com/apps/testing/com.trajectonomics.openjot"

/** The OpenJot Demo the Site serves: the app's build with the synthetic backend (ADR 0007, ADR 0039). */
export const OPENJOT_DEMO_PATH = `${OPENJOT_PATH}demo/`

/** The Demo in the page's Language: the app reads `?lang=` before it mounts. */
export function openJotDemoUrl(language: Language): string {
	return `${OPENJOT_DEMO_PATH}?lang=${language}`
}

/**
 * Where a download starts: the OpenJot Worker's short link, which finds the newest `openjot-v*` APK and
 * counts the download. The Site's build never learns a release URL (ADR 0032).
 */
export const OPENJOT_DOWNLOAD_URL = "https://trajectonomics.com/openjot/download"

/**
 * The paths under the OpenJot page that the OpenJot Worker's zone routes take from the Site: its short
 * links, its API and analytics proxy, and the comparison page with MeowJot (`apps/openjot/site`).
 */
export const OPENJOT_WORKER_PATHS: readonly string[] = Object.freeze([
	`${OPENJOT_PATH}download`,
	`${OPENJOT_PATH}go`,
	`${OPENJOT_PATH}api`,
	`${OPENJOT_PATH}ingest`,
	`${OPENJOT_PATH}meowjot-alternative`,
])

/** The comparison page's own Sitemap, which the Robots file names beside the Site's. */
export const OPENJOT_COMPARISON_SITEMAP_URL = `${ABSOLUTE_OPENJOT_URL}meowjot-alternative/sitemap.xml`

/** The MeowJot alternative page (`apps/openjot/site`), which the blog post and the FAQ link. */
export const OPENJOT_ALTERNATIVE_URL = `${ABSOLUTE_OPENJOT_URL}meowjot-alternative/`

const OPENJOT_COMPARISON_POST_PATH = "compare/openjot-vs-meowjot/"

/** The blog's OpenJot vs MeowJot comparison, in the Language the reader is on. */
export function openJotComparisonPostUrl(language: Language): string {
	return `${SITE_ORIGIN}${blogPathFor(language)}${OPENJOT_COMPARISON_POST_PATH}`
}

/** The same lookup's checksum file: the release's `SHA256SUMS`. */
export const OPENJOT_CHECKSUMS_URL = "https://trajectonomics.com/openjot/download/checksums"

/** Every `openjot-v*` release, with its notes and its checksums. */
export const OPENJOT_RELEASES_URL =
	"https://github.com/trajectonomics/trajectonomics/releases?q=openjot-v"

/** The app's source folder in the monorepo. */
export const OPENJOT_SOURCE_URL =
	"https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot"

/** The app's AGPL-3.0-only licence. */
export const OPENJOT_LICENCE_URL =
	"https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/LICENSE"

/** The app's docs folder in the monorepo: the policy and the terms live beside the app. */
const OPENJOT_DOCS_URL =
	"https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs"

/** The app's privacy policy, in the Language the page is read in: Thai ships its own file. */
export function openJotPrivacyPolicyUrl(language: Language): string {
	const file = language === "th" ? "privacy-policy.th.md" : "privacy-policy.md"
	return `${OPENJOT_DOCS_URL}/${file}`
}

/** The app's terms of service, in the same Language. */
export function openJotTermsUrl(language: Language): string {
	const file = language === "th" ? "terms-of-service.th.md" : "terms-of-service.md"
	return `${OPENJOT_DOCS_URL}/${file}`
}

/** Where to write about the app's privacy: the address the policy names. */
export const OPENJOT_PRIVACY_CONTACT_URL = "mailto:privacy@trajectonomics.com"

/**
 * The signing certificate's SHA-256 fingerprint, verbatim from the app's release docs: every released APK
 * is signed with the same key, and a file whose fingerprint differs must not be installed.
 */
export const OPENJOT_SIGNING_FINGERPRINT =
	"be15a0f5b17358990cecde23d3c49dc02a1741ee544006ac5b0114755041a3a1"
