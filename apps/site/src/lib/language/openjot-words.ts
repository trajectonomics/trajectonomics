import type { OpenJotDictionary } from "./openjot-dictionary"

/** The FAQ's words, which each Language's own file carries. */
export type OpenJotFaqWords = Pick<
	OpenJotDictionary,
	"faqEyebrow" | "faqHeading" | "faqQuestions" | "faqAnswers"
>

/** The closed-test sign-up form's words: three steps, the form's labels and its two results. */
export type OpenJotTestersWords = Pick<
	OpenJotDictionary,
	| "testersEyebrow"
	| "testersHeading"
	| "testersLede"
	| "testerStepTitles"
	| "testerStepCopies"
	| "testerEmailLabel"
	| "testerEmailPlaceholder"
	| "testerButton"
	| "testerNote"
	| "testerPrivacyLink"
	| "testerThanks"
	| "testerError"
	| "testerHeroLink"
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
