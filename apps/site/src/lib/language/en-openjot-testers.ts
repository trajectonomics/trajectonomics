import type { OpenJotTestersWords } from "./openjot-dictionary"
import type { OpenJotTesterProgressWords } from "./openjot-words"

/** The English words of the OpenJot page's closed-test sign-up form (ADR 0040). */
export const ENGLISH_OPENJOT_TESTERS: OpenJotTestersWords = Object.freeze({
	testersEyebrow: "Closed test",
	testersHeading: "Help OpenJot get on Google Play",
	testerEmailLabel: "Google account email",
	testerEmailPlaceholder: "you@gmail.com",
	testerButton: "Join the test",
	testerNote: "Used only for this test, then deleted.",
	testerPrivacyLink: "Privacy policy",
	testerThanks: "Got it. Two steps to finish:",
	testerError: "That didn't go through. Check the email and try again.",
	testerGroupLink: "1. Join the tester group",
	testerOptInLink: "2. Become a tester on Google Play",
	testerNewTabHint: " (opens in a new tab)",
	testerSameAccount: "Use the same Google account as on your Android phone for both.",
})

/** The English words of the tester goal counter in the hero's sign-up. */
export const ENGLISH_OPENJOT_TESTER_PROGRESS: OpenJotTesterProgressWords = Object.freeze({
	testerProgressEyebrow: "Help OpenJot reach the Play Store",
	testerProgressCount: "{current}/{goal} testers",
	testerProgressAria: "{current} of {goal} testers",
})
