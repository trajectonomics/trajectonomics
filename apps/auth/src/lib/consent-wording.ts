import { CONSENT_WORDINGS, wordingForConsent } from "../core/consent-wordings"
import { CONSENT_WORDING_VERSION } from "../core/marketing-consent-rules"
import type { Language } from "./language"

/**
 * The sentence a person agreed to, by `wordingVersion`. The account page shows the sentence the
 * stored version names, never today's wording, so a person can see exactly what they agreed to. A
 * wording change is a new version and a new row; the old sentence stays here, in
 * `src/core/consent-wordings.ts`, because the account export reads it too.
 */
export { CONSENT_WORDINGS }

/** The sentence one stored wording version stands for, in the reading language. */
export function consentWording(language: Language, wordingVersion: string): string {
	return wordingForConsent(wordingVersion, language)
}

/** The sentence the first-sign-in question shows, which is the version a new answer records. */
export function currentConsentWording(language: Language): string {
	return consentWording(language, CONSENT_WORDING_VERSION)
}
