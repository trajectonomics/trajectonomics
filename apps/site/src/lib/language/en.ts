import { ENGLISH_CONSENT } from "./en-consent"
import { ENGLISH_SECTIONS } from "./en-sections"
import type { LanguageEntry } from "./language"

/** English: the Language built at the Site's assets root, and the one a crawler abroad reads. */
export const ENGLISH: LanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	locale: "en_US",
	dictionary: Object.freeze({
		...ENGLISH_SECTIONS,
		...ENGLISH_CONSENT,
		documentTitle: "OpenRetire — free retirement planner for your desktop",
		description:
			"OpenRetire is a free retirement planner for your desktop. See when you can stop working. Your data stays on your computer, with no sign-up.",
		languageName: "English",
		languageSwitchLabel: "EN",
		languageMenuLabel: "Language",
		menuLabel: "Menu",
		shareMonths: Object.freeze([
			"Jan",
			"Feb",
			"Mar",
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		] as const),
		shareFreeLabel: "Free to stop",
		shareChartAlt: "A net-worth line, grey while working, turns orange at {date}: {free}.",
		shareCaption: "Free retirement planner for your desktop",
		heroHeadingPrefix: "Plan your retirement",
		heroHeadingAccent: "free, on your desktop.",
		heroSubline:
			"Enter your savings and spending, and see when you can stop working. Your data stays on your computer, with no sign-up.",
		heroDownloadSoon: "Download coming soon",
		factLabels: Object.freeze(["Desktop app", "Currency"] as const),
		factTexts: Object.freeze([
			"Download coming soon. Runs on your computer.",
			"Thai baht only, for now.",
		] as const),
		docsLink: "Docs",
		blogLink: "Blog",
		dataLink: "Data",
		openretireLink: "OpenRetire",
		openjotLink: "OpenJot",
		syncLink: "Sync",
		platformLink: "Platform",
		appsMenuLabel: "Apps",
		learnMenuLabel: "Learn",
		openretireNote: "Retirement planner",
		openjotNote: "Expense tracker",
		syncNote: "Every device",
		repoLinkLabel: "GitHub stars",
		licence: "AGPL-3.0-only",
		org: "trajectonomics",
		footerDisclaimer:
			"A bug is still possible. Tax is included only when you turn it on, and every figure says whether it includes tax. If you find a bug, report it on GitHub and we will fix it as soon as we can.",
		notFoundHeading: "Page not found",
		notFoundBody: "This link may have moved, or it may be mistyped.",
	}),
	ownerWritten: Object.freeze([] as const),
})
