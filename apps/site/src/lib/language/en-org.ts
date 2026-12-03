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
		"We build free, open-source tools that answer the money questions you actually ask. No accounts, no subscriptions, and your data stays on your machine.",
	heroCta: "See our products",
	productsEyebrow: "Products",
	productsHeading: "Two tools, one question each",
	productsLede: "Each answers a question about your money, and both keep your data yours.",
	openRetireName: "OpenRetire",
	openRetireQuestion: "When can I stop working?",
	openRetireLine:
		"A desktop app, CLI and agent skills that project your money to the date you can stop working.",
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
		"Deterministic",
		"Local-first",
		"Open source",
	] as const),
	buildCopies: Object.freeze([
		"Every projection, comparison and FI result comes from the traj engine — inspect its as-of date, version and scenario in JSON anytime.",
		"Same numbers, same answer. Neither the desktop app nor traj calls a model to compute your plan, so every result is repeatable.",
		"Runs on your desktop with your ledger in one file on your machine. No accounts, no cloud lock-in, no subscriptions.",
		"Free and AGPL-3.0 licensed. Read the code behind the desktop app and the engine that computes your future.",
	] as const),
	openEyebrow: "Open source",
	openHeading: "Built in the open",
	openLede:
		"The code, the data and the decisions are public, so every page you read is one you can check.",
	openDataLink: "Usage, counted in public",
	openBlogLink: "Blog",
	openDocsLink: "Docs",
	shareStatement: "Make informed decisions about your money. OpenRetire and OpenJot.",
})
