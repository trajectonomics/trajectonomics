import { isLanguage, type Language } from "./languages"

/**
 * The cookie the Language menu writes: the visitor's one choice, readable by every app on the
 * origin. The Site, the blog and the auth pages write it through this module.
 */
export const LANGUAGE_CHOICE_COOKIE = "traj_lang"

/** The cookie's one year, in seconds. */
export const LANGUAGE_CHOICE_MAX_AGE_SECONDS = 31_536_000

/**
 * The registrable domain the choice is scoped to on production. The Site and the blog are paths on
 * the apex, and the auth pages are on a subdomain, so a `Domain` cookie is what lets auth read the
 * choice the Site wrote, and the Site read the choice auth wrote.
 */
export const LANGUAGE_CHOICE_DOMAIN = "trajectonomics.com"

/** One cookie, split into its name and the value before any parameter. */
interface Cookie {
	readonly name: string
	readonly value: string
}

/**
 * Every cookie the `Cookie` header carries, in the order it was sent. A part with no name is
 * skipped, and a value keeps any `=` it contains.
 */
function cookiesOf(header: string): readonly Cookie[] {
	return header.split(";").flatMap((part) => {
		const [rawName = "", ...rest] = part.split("=")
		const name = rawName.trim()
		if (name.length === 0) return []
		return [{ name, value: rest.join("=").trim() }]
	})
}

/**
 * The Language the visitor's choice cookie names, or `undefined` when it names none the rule speaks.
 *
 * When the header carries several `traj_lang` values, the LAST one the rule speaks wins. Browsers
 * send older cookies first, so an old host-only cookie precedes the newer `Domain` cookie, and auth
 * cannot expire the apex host-only one: only the apex can, and it writes the expiry first.
 */
export function languageFromCookie(header: string | null): Language | undefined {
	if (header === null) return undefined
	const values = cookiesOf(header).filter((cookie) => cookie.name === LANGUAGE_CHOICE_COOKIE)
	for (let index = values.length - 1; index >= 0; index -= 1) {
		const value = values[index]?.value.trim().toLowerCase()
		if (value !== undefined && isLanguage(value)) return value
	}
	return undefined
}

/**
 * The `Domain` a choice cookie names for a request host: the registrable domain on production and
 * any of its subdomains, so every app under the zone reads the same choice, and none elsewhere. A
 * preview, `workers.dev` or `localhost` host would refuse a cookie for a domain it is not under.
 */
function choiceDomainFor(hostname: string): string | undefined {
	if (hostname === LANGUAGE_CHOICE_DOMAIN || hostname.endsWith(`.${LANGUAGE_CHOICE_DOMAIN}`)) {
		return LANGUAGE_CHOICE_DOMAIN
	}
	return undefined
}

/**
 * The `Set-Cookie` values one choice writes, in the order they must be sent.
 *
 * On production the first value expires the old host-only cookie the Site wrote before the choice
 * moved to the registrable domain: only the apex can clear a cookie it wrote without a `Domain`.
 * The second writes the shared `Domain` cookie. Any other host gets one host-only cookie, because a
 * `Domain` it is not under would be refused.
 */
export function languageChoiceCookies(language: Language, hostname: string): readonly string[] {
	const domain = choiceDomainFor(hostname)
	if (domain === undefined) {
		return Object.freeze([
			`${LANGUAGE_CHOICE_COOKIE}=${language}; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
		])
	}
	return Object.freeze([
		`${LANGUAGE_CHOICE_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`,
		`${LANGUAGE_CHOICE_COOKIE}=${language}; Domain=${domain}; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`,
	])
}
