import { HUB_COPY_EN } from "./hub-copy-en"
import { HUB_COPY_TH } from "./hub-copy-th"
import type { HubProduct } from "./hubs"
import type { Language } from "./languages"
import type { PostType } from "./posts"

/** A Post's address in the blog: its slug and its Post Type, from which its page's path follows. */
export interface PostAddress {
	readonly slug: string
	readonly type: PostType
}

/**
 * One part of an answer: plain text, or a link. A link names the page it leads to by `target`, and
 * the hub resolves that target's address in the Language the page is built in.
 */
export type HubCopyPart = string | { readonly text: string; readonly target: "install" | "guide" }

/** One question a hub shows, and the answer the page shows for it. */
export interface HubQuestionCopy {
	readonly question: string
	readonly answer: readonly HubCopyPart[]
}

/** One hub's words in one Interface Language. The copy is final: change it only with its owner. */
export interface HubCopy {
	/** The front page's link to the hub. */
	readonly linkLabel: string
	/** The hub's `<title>`, in full. */
	readonly title: string
	readonly description: string
	readonly heading: string
	readonly intro: string
	/** The hub's primary button, which links to the product's install section. */
	readonly install: string
	readonly questionsHeading: string
	readonly questions: readonly HubQuestionCopy[]
	readonly comparisonLabel: string
}

/** One hub's content that no Language changes: the Posts its links name. */
export interface HubContent {
	/** The install guide the FAQ's install answer links to, in the page's own tree. */
	readonly installGuide: PostAddress
	/** The comparison the hub links at its foot. */
	readonly comparison: PostAddress
}

/** Every hub's content, keyed by its Product: a hub with no entry here does not type-check. */
export const HUB_CONTENT: Readonly<Record<HubProduct, HubContent>> = Object.freeze({
	openjot: Object.freeze({
		installGuide: Object.freeze({ slug: "install-openjot-on-android", type: "guide" as const }),
		comparison: Object.freeze({ slug: "openjot-vs-meowjot", type: "compare" as const }),
	}),
})

/** Every hub's copy in each Interface Language, in one file per Language, as the Dictionaries are. */
export const HUB_COPY: Readonly<Record<Language, Readonly<Record<HubProduct, HubCopy>>>> =
	Object.freeze({ en: HUB_COPY_EN, th: HUB_COPY_TH })
