/** The English strings of the sections below the hero and of the footer's link columns (ADR 0012). */
import { ENGLISH_LIVE_DEMO } from "./en-live-demo"

export const ENGLISH_SECTIONS = Object.freeze({
	...ENGLISH_LIVE_DEMO,
	featuresEyebrow: "Features",
	featuresHeading: "What OpenRetire can do",
	featureTitles: Object.freeze([
		"Shows its working",
		"Thai income tax, when you want it",
		"Same numbers, same answer",
		"Your data stays on your computer",
		"Free and open source",
	] as const),
	featureCopies: Object.freeze([
		"Every figure shows the date of the data behind it and the app version that worked it out, so you can check it any time.",
		"Turn on Thai personal income tax when you want it, and see your bracket and the deductions that lower it. Every figure says whether tax is in it.",
		"The same data gives the same answer every time: the app works it out with plain code, not an AI guess.",
		"Everything lives in one file on your computer. No sign-up, no cloud needed.",
		"Free to use. The app's code and every formula behind it are open on GitHub, under AGPL-3.0.",
	] as const),
	featureShotNote: "The app, with sample data.",
	featureShotAlts: Object.freeze([
		"The desktop app's FI date view: the date you can stop working, the net worth chart behind it, and the as-of date and app version that produced it.",
		"The desktop app's Tax view: your top rate on a bracket chart, and the deductions that would lower your tax.",
	] as const),
	downloadEyebrow: "Download",
	downloadHeading: "Get OpenRetire for your computer",
	downloadLede:
		"Free for Linux, Windows and macOS. The builds are unsigned — there is no certificate yet — so your system may warn you first. Each card says what to expect.",
	downloadForYourSystem: "For your system",
	downloadPlatformLinux: "Linux",
	downloadPlatformWindows: "Windows",
	downloadPlatformMacos: "macOS",
	downloadLinuxNote:
		".deb for Debian and Ubuntu; AppImage is portable — it runs without installing.",
	downloadWindowsNote:
		'Unsigned, so SmartScreen may warn before it opens. Choose "More info", then "Run anyway".',
	downloadMacNote:
		'Unsigned, so macOS may warn the first time: Control-click (right-click) the app and choose Open. Not sure about Apple Silicon or Intel? Open "About This Mac".',
	downloadLinuxDeb: "Download .deb",
	downloadLinuxAppImage: "Download AppImage",
	downloadWindowsSetup: "Download setup (.exe)",
	downloadWindowsMsi: "Download .msi",
	downloadMacAppleSilicon: "Apple Silicon (.dmg)",
	downloadMacIntel: "Intel (.dmg)",
	downloadVerify:
		"Verify a download against checksums.txt on the release page, or check its attestation with",
	downloadVerifyCommand: "gh attestation verify",
	downloadAllDownloads: "All downloads & checksums",
	faqEyebrow: "FAQ",
	faqHeading: "Questions, answered",
	faqQuestions: Object.freeze([
		"When can I download the app?",
		"Is OpenRetire free?",
		"Does my financial data leave my machine?",
		"Why Thai baht only?",
		"Is this financial advice?",
		"How is tax handled?",
		"Will the answer change if I ask again?",
	] as const),
	faqAnswers: Object.freeze([
		"Now. Download for Linux, Windows or macOS — .deb or AppImage on Linux, a setup .exe or an .msi on Windows, and a .dmg on macOS, with the traj CLI bundled — from the download section on this page, or try the app with sample data at the top, with no sign-up.",
		"Yes. There is nothing to sign up for, and it is open source under AGPL-3.0.",
		"No. All your financial data is kept in one file on your computer, and the app does every calculation there.",
		"The first releases model Thailand: amounts in Thai baht, and Thai personal income tax when you turn it on. Other currencies are not supported yet.",
		"No. OpenRetire works only from your own numbers. It does not recommend funds, insurance or any other product, or tell you what to do, so check the figures before you act on them.",
		"Tax is included only when you turn it on. Without it, every figure is before tax, and each one says whether tax is in it.",
		"No. The same data and dates always give the same answer: the app works it out with plain code, not an AI guess, so anyone can check a figure.",
	] as const),
	footerTagline: "Free, open-source money apps: OpenRetire and OpenJot.",
	footerDocsLink: "All docs",
})
