import type { OpenJotTestersWords } from "./openjot-dictionary"
import type { OpenJotTesterProgressWords } from "./openjot-words"

/** The English words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const ENGLISH_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "Testers wanted",
	testersHeading: "Help OpenJot get on Google Play",
	testersLede:
		"Google Play asks for a test group first. Join with the Google account email on your Android phone.",
	testerStepTitles: Object.freeze([
		"Leave your email",
		"Join in two taps",
		"Stay 14 days",
	] as const),
	testerStepCopies: Object.freeze([
		"Use the Google account on your Android phone.",
		"Join the tester group, then become a tester on Google Play.",
		"Install from Google Play and stay joined.",
	] as const),
	testerEmailLabel: "Google account email",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "Join the test",
	testerNote:
		"We use your email only to contact you about this test. We delete it when testing ends, or sooner if you ask.",
	testerPrivacyLink: "Privacy policy",
	testerThanks: "Got it. Two steps to finish:",
	testerError: "That didn't go through. Check the email and try again.",
	testerGroupLink: "1. Join the tester group",
	testerOptInLink: "2. Become a tester on Google Play",
	testerNewTabHint: " (opens in a new tab)",
	testerSameAccount: "Use the same Google account as on your Android phone for both.",
	testerHeroLink: "Become a tester",
})

/** The English words of the tester goal counter in the testers section. */
export const ENGLISH_OPENJOT_TESTER_PROGRESS: OpenJotTesterProgressWords = Object.freeze({
	testerProgressEyebrow: "Help OpenJot reach the Play Store",
	testerProgressCount: "{current}/{goal} testers",
	testerProgressAria: "{current} of {goal} testers",
	testerProgressRemaining: "{remaining} more people and OpenJot can go on the Play Store.",
	testerProgressReached: "That's {goal} testers: OpenJot can go on the Play Store.",
})
