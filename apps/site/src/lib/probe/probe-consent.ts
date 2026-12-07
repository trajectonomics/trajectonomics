import { CONSENT_PARAM, type ConsentChoice } from "../analytics/consent"
import type { Language } from "../language/language"
import type { Probe } from "./probe"
import { CHOICE_CACHE, home, probe, type Signals } from "./probe-requests"

/**
 * A home that a consent answer personalised: it carries no validator, because the bytes now depend on the
 * answer, and its body states the answer. `contains` and `lacks` are the text the body must and must not
 * carry; `setsConsent` is set only when the request also has the answer's cookies written.
 */
export function personalised(
	language: Language,
	signals: Signals,
	body: Partial<Pick<Probe, "contains" | "lacks" | "setsConsent">>,
): Probe {
	return { ...home(language, signals), etag: null, ...body }
}

/** The consent link, which stores the answer it names and returns to the page it was asked on. */
export function consent(choice: ConsentChoice | "reset", address = "/"): Probe {
	return probe({
		path: `${address}?${CONSENT_PARAM}=${choice}`,
		status: 302,
		location: address,
		cacheControl: CHOICE_CACHE,
		setsConsent: choice,
	})
}
