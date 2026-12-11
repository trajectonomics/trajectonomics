import type { OpenJotDictionary } from "./openjot-dictionary"

/** The closed-test sign-up form's words: the form's labels and its two results. */
export interface OpenJotTestersWords {
	/** The small label above the sign-up section's heading: what the sign-up is for, in two words. */
	readonly testersEyebrow: string
	readonly testersHeading: string
	readonly testerEmailLabel: string
	readonly testerEmailPlaceholder: string
	readonly testerButton: string
	/** The privacy note under the form, before the policy link. */
	readonly testerNote: string
	readonly testerPrivacyLink: string
	/** The CSS :target messages a finished form lands on. */
	readonly testerThanks: string
	readonly testerError: string
	/** The thanks message's first link: the tester Google Group a tester joins themselves. */
	readonly testerGroupLink: string
	/** The thanks message's second link: the Play testing opt-in a joined tester opens. */
	readonly testerOptInLink: string
	/** The screen-reader words after each thanks link, which open in a new tab. */
	readonly testerNewTabHint: string
	/** The line under the two links: both steps need the same Google account as the phone. */
	readonly testerSameAccount: string
}

/** The hero's tester goal counter: the count and the bar's words. */
export type OpenJotTesterProgressWords = Pick<
	OpenJotDictionary,
	"testerProgressEyebrow" | "testerProgressCount" | "testerProgressAria"
>

/** The illustrated walkthrough's words: three steps and their screenshots. */
export type OpenJotHowWords = Pick<
	OpenJotDictionary,
	| "howEyebrow"
	| "howHeading"
	| "howLede"
	| "howStepTitles"
	| "howStepCopies"
	| "howSampleNote"
	| "howSlipAlt"
	| "howRowsAlt"
	| "howSummaryAlt"
>

/** The screen gallery's words: six more screens whole, in the order the strip shows them. */
export type OpenJotGalleryWords = Pick<
	OpenJotDictionary,
	| "galleryEyebrow"
	| "galleryHeading"
	| "galleryLede"
	| "galleryTitles"
	| "galleryCopies"
	| "galleryShotAlts"
>

/** The feature list's words: twelve capabilities, in the order the grid shows them. */
export type OpenJotCapabilitiesWords = Pick<
	OpenJotDictionary,
	| "capabilitiesEyebrow"
	| "capabilitiesHeading"
	| "capabilityTitles"
	| "capabilityCopies"
	| "capabilityShotAlts"
	| "capabilityShotNote"
>

/** The founder review's words: one public post, quoted with its source link. */
export type OpenJotReviewWords = Pick<
	OpenJotDictionary,
	"reviewEyebrow" | "reviewHeading" | "reviewQuote" | "reviewAuthor" | "reviewLinkLabel"
>
