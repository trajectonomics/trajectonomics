import type { Language } from "../language/language"
import { localizedUrl } from "../language/languages"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { GITHUB_OPENJOT_URL, SITE_ORIGIN } from "../site"
import { OPENJOT_LICENCE_URL, OPENJOT_PATH } from "../site/openjot"
import { ORGANIZATION_ID } from "./structured-data-organization"

/** The category schema.org gives an app that tracks a person's money. */
const APPLICATION_CATEGORY = "FinanceApplication"

/** The finer kind of finance app OpenJot is: a budget, a payday cycle and a wealth tracker, not a bank. */
const APPLICATION_SUB_CATEGORY = "Personal Finance, Budgeting & Wealth Tracking"

/** The platform the app installs on: Android, the only one the page names. */
const OPERATING_SYSTEM = "Android"

/** The download short link the page's download button goes to, which the OpenJot Worker answers (ADR 0014). */
const DOWNLOAD_URL = `${SITE_ORIGIN}${OPENJOT_PATH}download`

/** The screenshot the page shows of the app's home screen, which the Site serves beside the page. */
const SCREENSHOT_URL = `${SITE_ORIGIN}${OPENJOT_PATH}home.webp`

/** The MobileApplication node: OpenJot itself, the free Android app the page is about. */
export interface MobileApplicationNode {
	readonly "@type": "MobileApplication"
	readonly name: string
	readonly alternateName: string
	readonly applicationCategory: string
	readonly applicationSubCategory: string
	readonly operatingSystem: string
	readonly isAccessibleForFree: true
	readonly offers: {
		readonly "@type": "Offer"
		readonly price: string
		readonly priceCurrency: string
	}
	readonly url: string
	readonly downloadUrl: string
	readonly screenshot: string
	readonly featureList: readonly string[]
	readonly description: string
	readonly inLanguage: Language
	readonly license: string
	readonly publisher: { readonly "@id": string }
	readonly sameAs: readonly string[]
}

/** OpenJot as one Language's page describes it: the app's facts, its features in that Language, and its download. */
export function openJotApplication(language: Language): MobileApplicationNode {
	const dictionary = openJotDictionaryFor(language)
	return Object.freeze({
		"@type": "MobileApplication",
		name: "OpenJot",
		alternateName: "MooJot",
		applicationCategory: APPLICATION_CATEGORY,
		applicationSubCategory: APPLICATION_SUB_CATEGORY,
		operatingSystem: OPERATING_SYSTEM,
		isAccessibleForFree: true,
		offers: Object.freeze({ "@type": "Offer", price: "0", priceCurrency: "THB" }),
		url: localizedUrl(language, OPENJOT_PATH),
		downloadUrl: DOWNLOAD_URL,
		screenshot: SCREENSHOT_URL,
		featureList: Object.freeze([
			...new Set([...dictionary.featureTitles, ...dictionary.capabilityTitles]),
		]),
		description: dictionary.description,
		inLanguage: language,
		license: OPENJOT_LICENCE_URL,
		publisher: Object.freeze({ "@id": ORGANIZATION_ID }),
		sameAs: Object.freeze([GITHUB_OPENJOT_URL]),
	})
}
