import type { OrgDictionary } from "./org-dictionary"

/** The English words of the organisation's home (ADR 0045). */
export const ENGLISH_ORG: OrgDictionary = Object.freeze({
	documentTitle: "Trajectonomics — free, open-source money tools",
	description:
		"Trajectonomics builds free, open-source tools for your money: OpenRetire shows when you can stop working, and OpenJot tracks where it goes.",
	heroEyebrow: "Trajectonomics",
	heroHeadingPrefix: "Make informed decisions",
	heroHeadingAccent: "about your money.",
	heroSubline:
		"We build free, open-source money tools. Your records are stored on your device, and the same numbers always give the same answer.",
	heroCta: "See our products",
	productsEyebrow: "Products",
	productsHeading: "Two tools, one question each",
	productsLede: "Each answers a question about your money, and both keep your data yours.",
	openRetireName: "OpenRetire",
	openRetireQuestion: "When can I stop working?",
	openRetireLine:
		"Project when you can stop working and estimate your Thai income tax, on your desktop or through your AI agent.",
	openRetirePlatforms: "Desktop · CLI · AI agents",
	openRetireStatus: "Desktop download coming soon · CLI available today",
	openRetireImageAlt:
		"The desktop app's FI date view: the date you can stop working, the net worth chart behind it, and the as-of date and engine version that produced it.",
	openRetireLink: "See OpenRetire",
	openRetireDemoLink: "Try the live demo",
	openJotName: "OpenJot",
	openJotQuestion: "Where does my money go?",
	openJotLine:
		"A free, open-source Android app that reads Thai bank slips and turns them into an expense diary.",
	openJotPlatforms: "Android",
	openJotStatus: "In closed testing for Google Play · testers wanted",
	openJotImageAlt: "Home: a timeline of the day's expenses, each with a category",
	openJotLink: "See OpenJot",
	buildEyebrow: "Principles",
	buildHeading: "How we build",
	buildTitles: Object.freeze([
		"Shows its working",
		"Same input, same answer",
		"Your data stays with you",
		"Free and open source",
	] as const),
	buildCopies: Object.freeze([
		"Every figure in OpenRetire says what produced it and the date it was read at.",
		"Totals and projections come from plain code, never from an AI, so every result can be checked and repeated.",
		"Your records live on your computer or phone, with no account to create.",
		"Free to use, AGPL-3.0 licensed, and every line is on GitHub.",
	] as const),
	openEyebrow: "Open source",
	openHeading: "Built in the open",
	openLede:
		"The code, the data and the decisions are public, so every page you read is one you can check.",
	openDataLink: "Usage, counted in public",
	openBlogLink: "Blog",
	openDocsLink: "Docs",
	footerProductsLabel: "Products",
	footerSourceLabel: "Open source",
	footerMoreLabel: "More",
	footerLiveDemoLink: "Live demo",
	footerGithubLink: "GitHub",
	footerOrgLink: "trajectonomics",
	footerLicenceLink: "AGPL-3.0-only",
	footerDocsLink: "Docs",
	footerBlogLink: "Blog",
	footerDataLink: "Data",
	footerPrivacyLink: "Privacy",
	shareStatement: "Make informed decisions about your money. OpenRetire and OpenJot.",
})
