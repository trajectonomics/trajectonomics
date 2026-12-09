import type { PlatformDictionary, PlatformLanguageEntry } from "./platform-dictionary"

/** The English words of the Platform page (#1193). */
const ENGLISH_PLATFORM_DICTIONARY: PlatformDictionary = Object.freeze({
	documentTitle: "What the apps send us — Trajectonomics",
	description:
		"No app sends us your records. What OpenRetire, OpenJot and this website do send, why, and how to run the servers yourself.",
	eyebrow: "Platform",
	heroHeadingPrefix: "Your money",
	heroHeadingAccent: "stays on your device",
	heroSubline: "No app sends us your records. Here is what they do send, and when.",
	appsLabel: "What each app sends us",
	recordsLabel: "Your records",
	usageLabel: "Usage counts",
	accountLabel: "Account",
	openRetireName: "OpenRetire",
	openRetireKind: "Command line, Dashboard and desktop app",
	openJotName: "OpenJot",
	openJotKind: "Android app",
	websiteName: "This website",
	websiteKind: "trajectonomics.com",
	never: "Never",
	none: "None",
	openRetireUsage: "On. Turn it off with",
	openJotUsage: "Off until you turn it on",
	openJotAccount: "Only if you sign in",
	websiteUsage: "Page counts with no cookie; an id only if you tap Allow",
	websiteFormNote:
		"This website’s OpenJot tester form keeps the email you type, to invite you to the test.",
	detailsLead: "Exactly what is sent:",
	openJotPolicyLink: "OpenJot privacy policy",
	openRetireTelemetryLink: "OpenRetire usage counts",
	whyEyebrow: "Why",
	whyHeading: "What each one is for",
	whyTitles: Object.freeze(["Usage counts", "Account"] as const),
	whyCopies: Object.freeze([
		"They show how many people use each app each week and which features help. They never hold amounts, names or anything you type.",
		"It signs you in, and every app works the same without it. Soon it adds Your data, a page where you see and delete what we keep.",
	] as const),
	platformEyebrow: "The platform",
	platformHeading: "One free account, hosted by us",
	platformLede: "The account is free forever. Only hosted sync costs money.",
	platformParts: Object.freeze([
		"Account",
		"Your data: see and delete what we keep",
		"Feedback and donations",
		"Usage counts you allow",
	] as const),
	comingSoon: "Coming",
	accountCta: "Go to your account",
	privacyPolicyLink: "Privacy policy",
	controllerLead:
		"The founder holds this data as a person until a Trajectonomics company exists. Questions:",
	selfHostEyebrow: "Self-host",
	selfHostHeading: "Run the servers yourself",
	selfHostLede:
		"The apps need no account and no network. The servers they can use are open source: the sync relay, the MCP server and, later, a LINE bot.",
	modePlatform:
		"Your server, our free accounts. The people you allow sign in with a Trajectonomics account.",
	modeNone:
		"No accounts. By default it listens only on your computer or local network; to open it to the internet, set a server token.",
	selfHostOptIn:
		"Usage counts you allow still come to us, even with your own server: the server address and the platform are separate choices.",
	selfHostNoPlatform: "Planned: a build with no platform at all, for F-Droid.",
	selfHostStatus: "Not released yet. Each server gets its own guide when it ships.",
	selfHostMcp:
		"The OpenJot MCP server sends nothing to us. When you invite it into a space, it can read that space: hosted by us, the decrypted records it answers from sit on our server until you remove it in OpenJot; self-hosted, they sit on yours. Removing it ends its access to anything new.",
	selfHostLink: "Follow the sync server",
})

/** English's Platform page: the root language, at the assets root. */
export const ENGLISH_PLATFORM: PlatformLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_PLATFORM_DICTIONARY,
})
