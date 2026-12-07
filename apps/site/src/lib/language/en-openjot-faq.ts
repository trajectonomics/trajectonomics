import type { OpenJotFaqWords } from "./openjot-dictionary"

/** The English FAQ of the OpenJot page, ported from the app's own landing page (ADR 0032). */
export const ENGLISH_OPENJOT_FAQ: OpenJotFaqWords = Object.freeze({
	faqEyebrow: "FAQ",
	faqHeading: "Questions",
	faqQuestions: Object.freeze([
		"What happened to MooJot?",
		"How do I install the app?",
		"Does it work on iPhone?",
		"Does it need the internet?",
		"Does it cost anything?",
	] as const),
	faqAnswers: Object.freeze([
		"MooJot is now OpenJot, the same app by Trajectonomics.",
		"Join the test above: join the tester group, then become a tester on Google Play and install OpenJot from there.",
		"Not yet. OpenJot is Android-only for now.",
		"No. Slip reading, OCR and categories all run on the phone. When you're online, Google's ML Kit, which reads the English text on slips, sends Google usage stats such as your phone model and the app version, never the photo or its text. If you choose to share anonymous usage stats (never your records or amounts), the app also sends them when you're online.",
		"No. There are no ads and no subscription, and it's open source under the AGPL-3.0 license.",
	] as const),
	faqAlternativeLink: "Using MeowJot? See OpenJot as a MeowJot alternative",
	faqComparisonLink: "Read the OpenJot vs MeowJot comparison",
})
