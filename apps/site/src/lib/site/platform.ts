import type { Language } from "../language/language"
import { PLATFORM_PATH, SITE_ORIGIN } from "../site"

/** One Language's OpenJot privacy policy: the page's link to what that app sends. */
export { openJotPrivacyPolicyUrl as openJotPrivacyUrl } from "./openjot"

/** The Platform page on the Site: one address, in every Language the Site speaks (#1193). */
export { PLATFORM_PATH }

/** That address on the Site's own origin: every canonical, `og:url` and Sitemap entry names it. */
export const ABSOLUTE_PLATFORM_URL = `${SITE_ORIGIN}${PLATFORM_PATH}`

/**
 * The platform's live host: the account, the Your data page and the intake (root ADR 0001). It is
 * `platform.trajectonomics.com` since the host move (auth ADR 0006); the old host stays attached
 * as the legacy host for shipped clients.
 */
const PLATFORM_HOST = "https://platform.trajectonomics.com"

/** Where each Language's account page lives on the platform's host. */
const ACCOUNT_PATHS: Readonly<Record<Language, string>> = Object.freeze({
	en: `${PLATFORM_HOST}/account/`,
	th: `${PLATFORM_HOST}/th/account/`,
})

/** Where each Language's privacy policy lives on the platform's host. */
const PRIVACY_PATHS: Readonly<Record<Language, string>> = Object.freeze({
	en: `${PLATFORM_HOST}/privacy/`,
	th: `${PLATFORM_HOST}/th/privacy/`,
})

/** One Language's account page on the platform's host: the page's one filled action. */
export function platformAccountUrl(language: Language): string {
	return ACCOUNT_PATHS[language]
}

/** One Language's privacy policy on the platform's host: the page's one outlined action. */
export function platformPrivacyUrl(language: Language): string {
	return PRIVACY_PATHS[language]
}

/** OpenRetire's usage counts and the one command that turns them off: the page's other detail link. */
export const OPENRETIRE_TELEMETRY_URL =
	"https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli#telemetry"
