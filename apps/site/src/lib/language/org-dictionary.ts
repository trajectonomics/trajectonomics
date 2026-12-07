import { ENGLISH_ORG } from "./en-org"
import type { Language } from "./language"
import { LANGUAGES, languageHomeFile } from "./languages"
import { THAI_ORG } from "./th-org"

/**
 * Every string the organisation's home shows, the same keys in every Language (ADR 0045). The home
 * states the goal and names the two products; each product page keeps its own words.
 */
export interface OrgDictionary {
	/** The document title: what a tab and a search result show. */
	readonly documentTitle: string
	/** One line of summary, for a search result, a shared link and the share image. */
	readonly description: string
	/** The hero's mono label: the organisation's name. */
	readonly heroEyebrow: string
	/** The headline up to its accent: the plain run before the highlighted words. */
	readonly heroHeadingPrefix: string
	/** The words of the headline the accent colour highlights. */
	readonly heroHeadingAccent: string
	/** The lede under the headline: what the organisation builds and the promise it keeps. */
	readonly heroSubline: string
	/** The hero's filled link down to the products. */
	readonly heroCta: string
	/** The hero's text link to the hosted Demo. */
	readonly heroDemoLink: string
	/** The four facts of the strip under the hero. */
	readonly heroTrust: readonly string[]
	/** The label that says the hero's plan is a sample, not the reader's. */
	readonly planSample: string
	/** The sample plan's stop month, written on its line. */
	readonly planStopDate: string
	/** What the stop point means, under its month. */
	readonly planStopLabel: string
	/** The sample plan's picture, for a screen reader. */
	readonly planDescription: string
	/** The small label above the products' heading. */
	readonly productsEyebrow: string
	/** The products section's `h2`. */
	readonly productsHeading: string
	/** One line under the products' heading. */
	readonly productsLede: string
	/** OpenRetire's name, as the card heads it. */
	readonly openRetireName: string
	/** The question OpenRetire answers, in the same words its page opens with. */
	readonly openRetireQuestion: string
	/** One sentence on what OpenRetire is. */
	readonly openRetireLine: string
	/** The platforms OpenRetire ships as, separated by dots. */
	readonly openRetirePlatforms: string
	/** The card's status line: what is available and what is still coming. */
	readonly openRetireStatus: string
	/** The alt text of OpenRetire's screenshot: the desktop app's FI date view. */
	readonly openRetireImageAlt: string
	/** The card's filled link to the OpenRetire page. */
	readonly openRetireLink: string
	/** The card's outlined link to the hosted Demo. */
	readonly openRetireDemoLink: string
	/** OpenJot's name, as the card heads it. */
	readonly openJotName: string
	/** The question OpenJot answers. */
	readonly openJotQuestion: string
	/** One sentence on what OpenJot is, cut from its own page's summary. */
	readonly openJotLine: string
	/** The platform OpenJot ships on. */
	readonly openJotPlatforms: string
	/** The card's status line: its closed test, as its own page states it. */
	readonly openJotStatus: string
	/** The alt text of OpenJot's screenshot: the app's home screen. */
	readonly openJotImageAlt: string
	/** The card's link to the OpenJot page. */
	readonly openJotLink: string
	/** The small label above the build principles. */
	readonly buildEyebrow: string
	/** The principles section's `h2`. */
	readonly buildHeading: string
	/** Four principles' titles, in the order the page lists them. */
	readonly buildTitles: readonly string[]
	/** One sentence under each principle title, in the same order. */
	readonly buildCopies: readonly string[]
	/** The small label above the open-source section. */
	readonly openEyebrow: string
	/** The open-source section's `h2`. */
	readonly openHeading: string
	/** One line under the open-source heading. */
	readonly openLede: string
	/** The data site's link text: what the public usage numbers are. */
	readonly openDataLink: string
	/** The blog's link text. */
	readonly openBlogLink: string
	/** The Docs Portal's link text. */
	readonly openDocsLink: string
	/** The organisation footer's products column label. */
	readonly footerProductsLabel: string
	/** The organisation footer's source column label. */
	readonly footerSourceLabel: string
	/** The organisation footer's third column label: the pages the organisation publishes. */
	readonly footerMoreLabel: string
	/** The footer's link to the hosted Demo. */
	readonly footerLiveDemoLink: string
	/** The footer's link to the monorepo. */
	readonly footerGithubLink: string
	/** The footer's link to the organisation's GitHub account. */
	readonly footerOrgLink: string
	/** The footer's link to the licence the source ships under. */
	readonly footerLicenceLink: string
	/** The footer's link to the Docs Portal. */
	readonly footerDocsLink: string
	/** The footer's link to the blog. */
	readonly footerBlogLink: string
	/** The footer's link to the data site. */
	readonly footerDataLink: string
	/** The footer's link to the platform's privacy policy, in the page's Language (root ADR 0001). */
	readonly footerPrivacyLink: string
	/** The statement the organisation's share image prints: the headline and both products. */
	readonly shareStatement: string
}

/** One Language's organisation home: its build path and words. */
export interface OrgLanguageEntry {
	readonly language: Language
	/** The Language's build path, relative to the assets root: the home is the root itself. */
	readonly buildPath: string
	readonly dictionary: OrgDictionary
}

/** The organisation home's words, one per Language the Site speaks. */
const ORG_DICTIONARIES: Readonly<Record<Language, OrgDictionary>> = Object.freeze({
	en: ENGLISH_ORG,
	th: THAI_ORG,
})

/** Every Language the organisation home is built in: the same two the product pages speak. */
export const ORG_LANGUAGES: readonly OrgLanguageEntry[] = Object.freeze(
	LANGUAGES.map((entry) =>
		Object.freeze({
			language: entry.language,
			buildPath: entry.buildPath,
			dictionary: ORG_DICTIONARIES[entry.language],
		}),
	),
)

/** The config entry of one Language's organisation home. */
export function orgEntry(language: Language): OrgLanguageEntry {
	const entry = ORG_LANGUAGES.find((candidate) => candidate.language === language)
	if (entry === undefined) throw new Error(`the organisation home has no ${language} entry`)
	return entry
}

/** The organisation home's words for one Language. */
export function orgDictionaryFor(language: Language): OrgDictionary {
	return orgEntry(language).dictionary
}

/** The built file the organisation home is written to, relative to the assets root. */
export function orgBuildFile(language: Language): string {
	return languageHomeFile(language)
}
