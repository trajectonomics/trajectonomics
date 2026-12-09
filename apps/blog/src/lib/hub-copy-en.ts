import type { HubCopy } from "./hub-copy"
import type { HubProduct } from "./hubs"

/** OpenJot's hub in English. The copy is final: change it only with its owner. */
const OPENJOT = Object.freeze({
	linkLabel: "OpenJot guides",
	title: "OpenJot guides: free Thai expense tracker · Trajectonomics",
	description:
		"Guides for OpenJot, the free Android app that logs your spending from Thai bank slips: install it, budget from payday, import card statements, compare apps.",
	heading: "OpenJot guides",
	intro:
		"OpenJot is a free, open-source Android app that reads the payment slips your Thai banking apps save and logs each expense, sorted by category. No sign-up, no ads, and your records stay on your phone. Every OpenJot guide is on this page.",
	install: "Install OpenJot",
	questionsHeading: "Questions",
	questions: Object.freeze([
		{
			question: "What happened to MooJot?",
			answer: ["MooJot is now OpenJot, the same app by Trajectonomics."],
		},
		{
			question: "How do I install the app?",
			answer: [
				"Open the ",
				{ text: "OpenJot page", target: "install" },
				", sign up as a tester and join the tester group, then tap “Become a tester” on Google Play and install OpenJot. If you'd rather not wait, install the APK with ",
				{ text: "the OpenJot install guide", target: "guide" },
				".",
			],
		},
		{
			question: "Does it work on iPhone?",
			answer: ["Not yet. OpenJot is Android-only for now."],
		},
		{
			question: "Does it need the internet?",
			answer: [
				"No. Slip reading, OCR and categories all run on the phone. When you're online, Google's ML Kit, which reads the English text on slips, sends Google usage stats such as your phone model and the app version, never the photo or its text. If you choose to share anonymous usage stats (never your records or amounts), the app also sends them when you're online.",
			],
		},
		{
			question: "Does it cost anything?",
			answer: [
				"No. There are no ads and no subscription, and it's open source under the AGPL-3.0 license.",
			],
		},
	]),
	comparisonLabel: "Read the OpenJot vs MeowJot comparison",
} satisfies HubCopy)

/** Every hub's English copy, by Product: a Product with a hub has its copy here too. */
export const HUB_COPY_EN: Readonly<Record<HubProduct, HubCopy>> = Object.freeze({
	openjot: OPENJOT,
})
