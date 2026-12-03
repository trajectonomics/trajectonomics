/**
 * The values the Worker writes onto `<html>` on a sign-in page, so the page can offer its methods in
 * the decided order without a request of its own. `data-country` is omitted when Cloudflare's country
 * is unknown or a placeholder, which the page reads as Thailand (the Default Language's country).
 *
 * This module is pure: no I/O, no clock, no environment.
 */

export type SignInPageAttributes = {
	"data-country"?: string
	"data-sign-in-line": "on" | "off"
}

/** Cloudflare's "unknown" and Tor codes are not countries a person is in. */
const NOT_A_COUNTRY = new Set(["XX", "T1"])

/** ISO 3166 alpha-2 in capitals only: a lowercase or longer value is not trusted. */
const COUNTRY_CODE = /^[A-Z]{2}$/

export function signInPageAttributes(
	cfCountry: unknown,
	lineConfigured: boolean,
): SignInPageAttributes {
	const attributes: SignInPageAttributes = { "data-sign-in-line": lineConfigured ? "on" : "off" }
	if (
		typeof cfCountry === "string" &&
		COUNTRY_CODE.test(cfCountry) &&
		!NOT_A_COUNTRY.has(cfCountry)
	) {
		attributes["data-country"] = cfCountry
	}
	return attributes
}
