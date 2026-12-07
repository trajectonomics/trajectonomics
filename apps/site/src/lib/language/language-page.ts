import type { Language } from "./language"

/**
 * The pages the Site builds in every Language: its organisation home at `/`, OpenRetire at
 * `/openretire/`, OpenJot at `/openjot/`, Sync at `/sync/` and the Platform page at `/platform/`
 * (ADR 0045, root ADR 0001).
 */
export type PageKind = "home" | "openretire" | "openjot" | "sync" | "platform"

/** One page of the Site, in one Language: where it is built, what it states and which card it advertises. */
export interface LanguagePage {
	readonly kind: PageKind
	readonly language: Language
	/** The English address of the page, which the Language's copies share and `x-default` names (ADR 0047). */
	readonly englishAddress: string
	/** The address a visitor reaches this Language's copy at: the English address, or its Thai prefix. */
	readonly address: string
	/** That address on the Site's own origin: the page's canonical and `og:url`. */
	readonly absoluteUrl: string
	/** The built file, relative to the assets root. */
	readonly buildFile: string
	readonly documentTitle: string
	readonly description: string
	readonly locale: string
	readonly shareImageUrl: string
	readonly shareImageAlt: string
}
