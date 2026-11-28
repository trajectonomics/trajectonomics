import type { SyncDictionary, SyncLanguageEntry } from "./sync-dictionary"

/** The English words of the Sync page (#971). */
const ENGLISH_SYNC_DICTIONARY: SyncDictionary = Object.freeze({
	documentTitle: "traj Sync — your money, on every computer",
	description:
		"End-to-end-encrypted sync for traj, coming soon. $6 a month or $60 a year, 2 months free. Join the free waitlist.",
	heroHeadingPrefix: "Your money,",
	heroHeadingAccent: "on every computer",
	comingSoon: "Coming soon",
	pictureAlt: "Two laptops joined by an encrypted link through a padlock",
	pictureCaption: "Encrypted before it leaves your device",
	priceMonthlyUnit: "/ month",
	priceYearlyLead: "or ",
	priceYearlyUnit: " / year · ",
	priceYearlyFree: "2 months free",
	waitlistCta: "Join the waitlist (free)",
	waitlistNote: "We email you once, when it launches",
	pointTitles: Object.freeze([
		"We can't read your data",
		"All your computers",
		"Lose a laptop, keep your data",
	] as const),
	selfHostLead: "traj is always free · Prefer your own server?",
	selfHostLink: "Self-host free with Docker",
	faqSummary: "Questions",
	faqAnswer:
		"If you lose your password and your recovery key, we can't recover your data, because we can't read it.",
})

/** English's Sync page: the fallback Language, at the assets root. */
export const ENGLISH_SYNC: SyncLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_SYNC_DICTIONARY,
})
