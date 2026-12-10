import type { Language } from "../language/language"
import { localizedPath } from "../language/languages"
import type { OrgDictionary } from "../language/org-dictionary"
import {
	blogPathFor,
	DATA_PATH,
	DEMO_PATH,
	DOCS_PATH,
	GITHUB_ISSUES_URL,
	GITHUB_ORG_URL,
	GITHUB_REPO_URL,
	LICENCE_URL,
	OPENJOT_PATH,
	OPENRETIRE_PATH,
	PLATFORM_PATH,
} from "../site"

/** One link in a footer column: the words it shows and where it goes. */
export interface FooterLink {
	readonly text: string
	readonly href: string
	/** `nofollow` on a link that changes the visitor's state rather than naming a page. */
	readonly rel?: string
}

/** One footer column: a mono label and its links. The page's one `nav` is the header's, so these are lists. */
export interface FooterColumn {
	readonly label: string
	readonly links: readonly FooterLink[]
}

/**
 * The footer's three columns, which every page ends with (ADR 0052): both products, where the source lives,
 * and the pages the organisation publishes. The footer names no product fine print.
 */
export function organisationFooterColumns(
	dictionary: OrgDictionary,
	language: Language,
): readonly FooterColumn[] {
	return [
		{
			label: dictionary.footerProductsLabel,
			links: [
				{ text: dictionary.openRetireName, href: localizedPath(language, OPENRETIRE_PATH) },
				{ text: dictionary.openJotName, href: localizedPath(language, OPENJOT_PATH) },
				{ text: dictionary.footerLiveDemoLink, href: DEMO_PATH },
			],
		},
		{
			label: dictionary.footerSourceLabel,
			links: [
				{ text: dictionary.footerGithubLink, href: GITHUB_REPO_URL },
				{ text: dictionary.footerOrgLink, href: GITHUB_ORG_URL },
				{ text: dictionary.footerLicenceLink, href: LICENCE_URL },
				{ text: dictionary.footerIssuesLink, href: GITHUB_ISSUES_URL },
			],
		},
		{
			label: dictionary.footerMoreLabel,
			links: [
				{ text: dictionary.footerPlatformLink, href: localizedPath(language, PLATFORM_PATH) },
				{ text: dictionary.footerDocsLink, href: DOCS_PATH },
				{ text: dictionary.footerBlogLink, href: blogPathFor(language) },
				{ text: dictionary.footerDataLink, href: DATA_PATH },
				{ text: dictionary.footerPrivacyLink, href: localizedPath(language, PLATFORM_PATH) },
			],
		},
	]
}
