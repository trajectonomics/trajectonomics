import type { OpenJotDictionary } from "./openjot-dictionary"

/** The FAQ's words, which each Language's own file carries. */
export type OpenJotFaqWords = Pick<
	OpenJotDictionary,
	"faqEyebrow" | "faqHeading" | "faqQuestions" | "faqAnswers"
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
