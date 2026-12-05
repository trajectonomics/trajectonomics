/**
 * Which sign-in methods the page offers, and in which order.
 *
 * The list depends on the app asking (`client_id` in the page's query) and on the visitor's country:
 * LINE is local in Thailand, and an unknown country counts as Thailand because Thai is the Default
 * Language. An app that only wants a name and a picture (OpenJot) keeps its main column short and
 * puts GitHub and the passkey under "More ways to sign in". LINE never appears at all unless its
 * channel is configured.
 *
 * This module is pure: no I/O, no clock, no environment.
 */

export type SignInMethod = "line-th" | "google" | "github" | "passkey"

/** The one client whose sign-in page is deliberately short. */
export const OPENJOT_CLIENT_ID = "openjot"

export type SignInOptions = {
	/** The buttons in the main column, in order. The first is the page's one primary action. */
	readonly main: readonly SignInMethod[]
	/** The buttons the "More ways to sign in" control reveals, in order. */
	readonly more: readonly SignInMethod[]
}

/**
 * The country LINE is local in. An unknown country (`null`) is treated as Thailand, the country of
 * the Default Language; a known country has its own channel and provider id later (ADR 0007).
 */
function lineIsLocal(country: string | null): boolean {
	return country === null || country === "TH"
}

export function signInOptions(input: {
	/** The OAuth `client_id` in the page's query, or `null` when the page was opened directly. */
	clientId: string | null
	/** ISO 3166 alpha-2 from Cloudflare, or `null` when the edge does not know. */
	country: string | null
	lineConfigured: boolean
}): SignInOptions {
	const localLine = input.lineConfigured && lineIsLocal(input.country)
	const remoteLine = input.lineConfigured && !lineIsLocal(input.country)

	if (input.clientId === OPENJOT_CLIENT_ID) {
		const main: SignInMethod[] = localLine ? ["line-th", "google"] : ["google"]
		const more: SignInMethod[] = [
			...(remoteLine ? (["line-th"] as const) : []),
			"github",
			"passkey",
		]
		return { main, more }
	}

	const main: SignInMethod[] = [
		...(localLine ? (["line-th"] as const) : []),
		"google",
		"github",
		"passkey",
	]
	return { main, more: remoteLine ? ["line-th"] : [] }
}
