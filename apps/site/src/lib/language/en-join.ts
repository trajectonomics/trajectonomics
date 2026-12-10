import type { JoinDictionary, JoinLanguageEntry } from "./join-dictionary"

/** The English words of the Join page (#1518). */
const ENGLISH_JOIN_DICTIONARY: JoinDictionary = Object.freeze({
	documentTitle: "Join a space with an invite link — Trajectonomics",
	heading: "Join with a link",
	openJotLead:
		"In OpenJot, paste the whole invite link under “Join with a link” and send your join request.",
	cliLead: "On a computer, run this with OpenRetire, then paste the whole link as one line:",
	cliCommand: "openretire sync join-space --my-name YourName",
	cliNote: "It reads that one line as the invite link. YourName is the name the inviter sees.",
	privacy:
		"This page never sees your link. The part after # stays in your browser: nothing here reads it, copies it, or sends it anywhere.",
})

/** English's Join page: the root language, at the assets root. */
export const ENGLISH_JOIN: JoinLanguageEntry = Object.freeze({
	language: "en",
	buildPath: "",
	dictionary: ENGLISH_JOIN_DICTIONARY,
})
