import { fromHex, toBase64url } from "../../src/index"
import type { Row } from "./invite-check"
import { GENESIS, INVITER, SECRET, SPACE } from "./invite-fixtures"

const BASE = `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&k=${toBase64url(fromHex(SECRET))}`

/** A link field refused as its own row: the text after the base, the case name, and why. */
const refusal = (name: string, tail: string, note: string): Row => [
	`invite link: ${name}`,
	"invite-link-parse",
	{ text: `${BASE}${tail}` },
	{ error: "invalid-input" },
	note,
]

/** One spelling per link (ADR 0010, decision 2): `a` and `r` as `encodeURIComponent` writes them, and a bare relay origin. */
export const INVITE_ROWS_12: readonly Row[] = [
	refusal(
		"refuse an a with a needless escape",
		"&a=acc%2Dbo",
		"encodeURIComponent leaves - alone, so %2D is a second spelling.",
	),
	refusal(
		"refuse an r written without escapes",
		`&a=${INVITER}&r=https://relay.example.org`,
		"encodeURIComponent escapes : and /.",
	),
	refusal(
		"refuse lowercase percent hex",
		`&a=${INVITER}&r=https%3a%2f%2frelay.example.org`,
		"encodeURIComponent writes uppercase hex.",
	),
	refusal(
		"refuse r with a trailing slash",
		`&a=${INVITER}&r=${encodeURIComponent("https://relay.example.org/")}`,
		"An origin has no path, not even /.",
	),
	refusal(
		"refuse r with user info",
		`&a=${INVITER}&r=${encodeURIComponent("https://bo@relay.example.org")}`,
		"An origin has no user info.",
	),
	refusal(
		"refuse r with a port above 65535",
		`&a=${INVITER}&r=${encodeURIComponent("https://relay.example.org:65536")}`,
		"A port is at most 65535.",
	),
	[
		"invite link: refuse a lone surrogate before the fragment",
		"invite-link-parse",
		{ text: `x\ud800${BASE}&a=${INVITER}` },
		{ error: "invalid-input" },
		"The link text decodes as a whole before the fragment is read: a lone surrogate anywhere is invalid-input.",
	],
]
