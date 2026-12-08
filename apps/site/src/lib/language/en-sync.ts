import type { SyncDictionary, SyncLanguageEntry } from "./sync-dictionary"

/** The English words of the Sync page (#971). */
const ENGLISH_SYNC_DICTIONARY: SyncDictionary = Object.freeze({
	documentTitle: "OpenRetire Sync — your money, on every device",
	description:
		"End-to-end-encrypted sync for OpenRetire, coming soon. $6 a month or $60 a year, 2 months free. Join the free waitlist.",
	heroHeadingPrefix: "Your money,",
	heroHeadingAccent: "on every device",
	heroSubline:
		"OpenRetire and OpenJot are free. Sync keeps your money the same on your laptop and your phones, and we can’t read it.",
	comingSoon: "Coming soon",
	encryptedLabel: "End-to-end encrypted",
	pictureAlt:
		"Sync as a locked cloud at the top, passing a change from one of two laptops running OpenRetire down to the other laptop and two phones running OpenJot",
	pictureCaption: "One ledger, every device",
	priceMonthlyUnit: "/ month",
	priceYearlyLead: "or ",
	priceYearlyUnit: " / year · ",
	priceYearlyFree: "2 months free",
	pricingEyebrow: "Pricing",
	pricingHeading: "Pick a plan",
	pricingPlanName: "Sync",
	pricingIncludes: Object.freeze([
		"For you and a partner",
		"Every computer and phone you both use",
		"OpenRetire and OpenJot in step",
		"End-to-end encrypted",
		"A 7-day free trial, planned for launch",
	] as const),
	syncAccounts: "2 accounts",
	familyPlanName: "Family",
	familyAccounts: "5 accounts",
	familyIncludes: Object.freeze([
		"Everything in Sync",
		"Each person with a private ledger",
		"For kids, parents or anyone at home",
		"One bill for everyone",
	] as const),
	familyCta: "Join the Family waitlist",
	founderPlanName: "Founding Member",
	founderSeats: "20 seats",
	founderLede: "Back the founder working on OpenRetire full time.",
	founderIncludes: Object.freeze([
		"Everything in Sync",
		"A monthly call with the founder, and your feedback goes first",
		"Early access to new features",
		"A Founding Member role on Discord",
	] as const),
	founderCta: "Ask for a founder seat",
	founderNote: "Opens after Sync launches. We’ll email you when it does.",
	pricingSelfHost: "Prefer your own server?",
	waitlistCta: "Join the waitlist (free)",
	waitlistNote: "We email you once, when it launches",
	selfHostCta: "Self-host free",
	featuresEyebrow: "Why sync",
	featuresHeading: "Your data stays yours",
	featureTitles: Object.freeze([
		"We can’t read your data",
		"All your devices",
		"Lose a laptop, keep your data",
		"Run it yourself, free",
	] as const),
	featureCopies: Object.freeze([
		"It’s locked on your device before it leaves; we only ever store the locked copy.",
		"Jot on your phone with OpenJot, plan on your laptop with OpenRetire; they stay in step.",
		"Sign in on a new one with your password or recovery key.",
		"The sync server is open source; self-host it with Docker.",
	] as const),
	faqEyebrow: "Questions",
	faqHeading: "Before you join",
	faqQuestions: Object.freeze([
		"How is sync different from OpenRetire?",
		"Can you read my data?",
		"What if I forget my password?",
		"When does it launch?",
		"Is there a free trial?",
		"Can my family share?",
		"Does the price include tax?",
		"Can I run the server myself?",
	] as const),
	faqAnswers: Object.freeze([
		"OpenRetire is free and works on one computer. Sync is the paid add-on that keeps several computers in step.",
		"No. It’s encrypted on your device before it’s sent, and only you hold the key.",
		"Use your recovery key. If you lose both, we can’t recover your data, because we can’t read it.",
		"We’re building it now. Join the waitlist and we’ll email you once, when it’s ready.",
		"Yes. We plan a 7-day free trial when sync launches.",
		"Yes. Sync covers you and a partner, and Family covers five people, each with a private ledger. On both plans, shared household ledgers, a read-only summary and emergency access come after personal sync.",
		"Sales tax or VAT is worked out at checkout, from where you live.",
		"Yes. The server will be open source and free to self-host with Docker.",
	] as const),
})

/** English's Sync page: the root language, at the assets root. */
export const ENGLISH_SYNC: SyncLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_SYNC_DICTIONARY,
})
