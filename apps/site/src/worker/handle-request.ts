import { chooseLanguage, languageFromCookie, languageQueryOf } from "@trajectonomics/language"
import { CONSENT_PARAM, consentFromRequest } from "../lib/analytics/consent"
import { ROOT_LANGUAGE } from "../lib/language/language"
import {
	consentResponse,
	type IdSource,
	PERSONALISED_DROPPED_HEADERS,
	personalisedHome,
	signalsOf,
} from "./consent-answer"
import {
	choiceResponse,
	isOldAddress,
	isThaiBlogAddress,
	languageRedirect,
	movedToAddress,
	movedToBlog,
	type PageMatch,
	pageAt,
	trailingSlashResponse,
} from "./page-address"
import { bodyOf } from "./response-body"

/** What the answer at a page address depends on, in the order the response names them. */
const VARY = "Cookie, Accept-Language, CF-IPCountry, Sec-GPC, DNT"

/** A page is private, so no shared cache hands one visitor's Language to another, and revalidated. */
const PAGE_CACHE_CONTROL = "private, no-cache"

/** The assets binding the Worker hands every path but its pages and the old prefixes back to. */
export interface Assets {
	fetch(request: Request): Promise<Response>
}

/** The conditional headers a revalidation carries, so a 304 describes the bytes it stands for. */
function conditionalHeaders(request: Request): Headers {
	const headers = new Headers()
	for (const name of ["If-None-Match", "If-Modified-Since"]) {
		const value = request.headers.get(name)
		if (value !== null) headers.set(name, value)
	}
	return headers
}

/**
 * The answer at one page address. A Thai path always serves Thai, so a crawler and a shared link reach
 * the page it names. A root path serves the Language the visitor's signals choose, and sends any other
 * Language's visitor to that Language's copy of the page (ADR 0047).
 */
async function pageResponse(
	request: Request,
	assets: Assets,
	newId: IdSource,
	url: URL,
	match: PageMatch,
): Promise<Response> {
	const state = consentFromRequest(signalsOf(request))
	const chosen = chooseLanguage(
		languageFromCookie(request.headers.get("cookie")),
		request.headers.get("accept-language"),
		request.headers.get("cf-ipcountry"),
	)
	if (match.language === ROOT_LANGUAGE && chosen !== match.language) {
		return languageRedirect(url, match, chosen)
	}
	const decided = state.kind !== "undecided"
	const assetRequest = new Request(new URL(match.page.assetPath(match.language), url.origin), {
		method: "GET",
		headers: decided ? new Headers() : conditionalHeaders(request),
	})
	const assetResponse = await assets.fetch(assetRequest)
	const headers = new Headers(assetResponse.headers)
	headers.set("Vary", VARY)
	headers.set("Cache-Control", PAGE_CACHE_CONTROL)
	if (!decided) {
		return new Response(bodyOf(request, assetResponse), { status: assetResponse.status, headers })
	}
	for (const name of PERSONALISED_DROPPED_HEADERS) headers.delete(name)
	return personalisedHome(request, assetResponse, headers, state, newId)
}

/**
 * Answer each page address in both Languages, the Language choice link, the consent link and the old
 * prefixes, and hand every other path to assets. `newId` mints a visitor id; a test passes a fixed one.
 */
export function handleRequest(
	request: Request,
	assets: Assets,
	newId: IdSource = () => crypto.randomUUID(),
): Promise<Response> {
	const url = new URL(request.url)
	if (isOldAddress(url.pathname)) return Promise.resolve(movedToAddress(url))
	if (isThaiBlogAddress(url.pathname)) return Promise.resolve(movedToBlog(url))
	const match = pageAt(url.pathname)
	if (match === undefined) {
		const slashed = pageAt(`${url.pathname}/`)
		if (slashed !== undefined) {
			return Promise.resolve(trailingSlashResponse(url, `${url.pathname}/`))
		}
		return assets.fetch(request)
	}
	const query = languageQueryOf(url.search)
	if (query.present) return Promise.resolve(choiceResponse(url, match, query))
	if (url.searchParams.has(CONSENT_PARAM)) {
		return Promise.resolve(
			consentResponse(request, url.searchParams.get(CONSENT_PARAM), newId, url.pathname),
		)
	}
	return pageResponse(request, assets, newId, url, match)
}
