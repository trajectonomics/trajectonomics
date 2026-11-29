import type { OpenJotTestersWords } from "./openjot-dictionary"

/** The English words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const ENGLISH_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "Testers wanted",
	testersHeading: "Help OpenJot get on Google Play",
	testersLede:
		"Google Play asks for a test group first. Join with the Google account email on your Android phone.",
	testerStepTitles: Object.freeze(["Leave your email", "Get your invite", "Stay 14 days"] as const),
	testerStepCopies: Object.freeze([
		"Use the Google account on your Android phone.",
		"We email a link to join on Google Play.",
		"Install from that link and stay joined.",
	] as const),
	testerEmailLabel: "Google account email",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "Join the test",
	testerNote:
		"We use your email only to invite and contact you about this test. We delete it when testing ends, or sooner if you ask.",
	testerPrivacyLink: "Privacy policy",
	testerThanks: "Got it. We'll email your invite.",
	testerError: "That didn't go through. Check the email and try again.",
	testerHeroLink: "Become a tester",
})
