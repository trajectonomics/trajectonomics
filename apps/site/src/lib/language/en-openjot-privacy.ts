import type { OpenJotPrivacyWords } from "./openjot-dictionary"

/**
 * The English words of the OpenJot page's Privacy section, kept verbatim from the app's own landing
 * page: the port claims exactly what that page claimed, and nothing more (ADR 0032).
 */
export const ENGLISH_OPENJOT_PRIVACY: OpenJotPrivacyWords = Object.freeze({
	privacyEyebrow: "Privacy",
	privacyHeading: "Your money is your business",
	privacyTitles: Object.freeze([
		"Stays on your phone",
		"Only slip albums",
		"No account needed",
		"No ads, no tracking unless you say yes",
	] as const),
	privacyCopies: Object.freeze([
		"Your ledger is stored on your phone, and OpenJot never sends it anywhere.",
		"By default it never opens your camera photos, screenshots or downloads.",
		"No sign-up and no log-in needed. The Trajectonomics account is optional.",
		"OpenJot sends your information only when you choose it: anonymous stats, feedback, or a slip you have previewed with its details masked. Never your records or amounts. If you track investments, it downloads a public price list, which you can turn off. Google's ML Kit, which reads the English text on slips, sends Google its own usage stats, but not your photos or what they say. This website uses cookies only if you allow them.",
	] as const),
	privacyDetails: "Details",
	privacyPolicyLink: "Privacy policy",
	termsLink: "Terms of service",
	privacyContactLink: "Privacy contact",
})
