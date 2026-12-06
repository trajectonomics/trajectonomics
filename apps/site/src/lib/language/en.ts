import { releaseFor } from "../site/release-snapshot"
import { ENGLISH_CONSENT } from "./en-consent"
import { ENGLISH_SECTIONS } from "./en-sections"
import type { LanguageEntry } from "./language"

/** The release strings English prints, from the committed Release snapshot. */
const RELEASE = releaseFor("en")

/** English: the Language built at the Site's assets root, and the one a crawler abroad reads. */
export const ENGLISH: LanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	locale: "en_US",
	dictionary: Object.freeze({
		...ENGLISH_SECTIONS,
		...ENGLISH_CONSENT,
		documentTitle: "OpenRetire — desktop financial simulation software",
		description:
			"OpenRetire is a free, open-source financial simulation desktop app (download coming soon), also available as the traj CLI and AI agent skills.",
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
		shareCaption: "Open-source financial simulation for your desktop",
		heroHeadingPrefix: "Financial simulation software",
		heroHeadingAccent: "for your desktop",
		heroVersion: RELEASE.heroVersion,
		heroLicence: "AGPL-3.0 · open source",
		releaseLine: RELEASE.releaseLine,
		releaseDate: RELEASE.releaseDate,
		heroSubline:
			"Free, open-source financial simulation on your desktop — local-first, no accounts, no subscriptions. Also ships as the traj CLI and AI agent skills.",
		heroDownloadSoon: "Download link coming soon",
		heroSecondaryLink: "Use traj CLI & skills",
		factLabels: Object.freeze(["Desktop app", "Currency", "CLI & agents"] as const),
		factTexts: Object.freeze([
			"Download link coming soon. Local-first, runs on your machine.",
			"Thai baht only, for now.",
			"Available today: traj CLI (~100 MB first run) and skills for Claude Code, Codex or Grok Build.",
		] as const),
		docsLink: "Docs",
		blogLink: "Blog",
		dataLink: "Data",
		openretireLink: "OpenRetire",
		openjotLink: "OpenJot",
		repoLinkLabel: "GitHub stars",
		cliInstallLink: "Install the CLI directly",
		copy: "Copy prompt to your AI agents",
		copied: "Prompt copied",
		copiedLabel: "Copied",
		copyFailed: "Select the prompt and copy it.",
		licence: "AGPL-3.0-only",
		org: "trajectonomics",
		footerDisclaimer:
			"A bug is still possible. Tax is applied only when you ask for it, and every figure says whether it includes tax. Trust the figures traj returns. If you find a bug, open an issue on https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli and we will update it as soon as we can.",
		notFoundHeading: "Page not found",
		notFoundBody: "This link may have moved, or it may be mistyped.",
	}),
	ownerWritten: Object.freeze([] as const),
})
