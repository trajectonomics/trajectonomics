import type { OpenJotDictionary } from "./openjot-dictionary"

/** The FAQ's words, which each Language's own file carries. */
export type OpenJotFaqWords = Pick<
	OpenJotDictionary,
	| "faqEyebrow"
	| "faqHeading"
	| "faqQuestions"
	| "faqAnswers"
	| "faqAlternativeLink"
	| "faqComparisonLink"
>

/** The closed-test sign-up form's words: three steps, the form's labels and its two results. */
export interface OpenJotTestersWords {
	readonly testersEyebrow: string
	readonly testersHeading: string
	readonly testersLede: string
	/** Three sign-up steps, in the order the page lists them. */
	readonly testerStepTitles: readonly string[]
	/** One short sentence per sign-up step, in the same order, at most twelve words. */
	readonly testerStepCopies: readonly string[]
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
	/** The hero's and the closing section's one action, which scrolls to the form. */
	readonly testerHeroLink: string
}

/** The hero's tester goal counter: the count, the bar's words and the sentence. */
export type OpenJotTesterProgressWords = Pick<
	OpenJotDictionary,
	| "testerProgressEyebrow"
	| "testerProgressCount"
	| "testerProgressAria"
	| "testerProgressRemaining"
	| "testerProgressReached"
>

/** The Privacy section's words: the ported claims, and the three links under them. */
export type OpenJotPrivacyWords = Pick<
	OpenJotDictionary,
	| "privacyEyebrow"
	| "privacyHeading"
	| "privacyTitles"
	| "privacyCopies"
	| "privacyDetails"
	| "privacyPolicyLink"
	| "termsLink"
	| "privacyContactLink"
>
