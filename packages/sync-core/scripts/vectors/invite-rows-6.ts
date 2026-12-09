import { fromHex, toBase64url } from "../../src/index"
import { fixed } from "./helpers"
import { nonCanonical } from "./invite-builders"
import type { Row } from "./invite-check"
import { GENESIS, INVITER, SECRET, SPACE } from "./invite-fixtures"

export const INVITE_ROWS_6: readonly Row[] = [
	[
		"invite link: refuse a missing key",
		"invite-link-parse",
		{ text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}` },
		{ error: "invalid-input" },
		"k is required.",
	],
	[
		"invite link: refuse a duplicate key",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}`,
		},
		{ error: "invalid-input" },
		"Each key appears once.",
	],
	[
		"invite link: refuse an unknown key",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&x=1`,
		},
		{ error: "invalid-input" },
		"No other key is allowed.",
	],
	[
		"invite link: refuse an uppercase space id",
		"invite-link-parse",
		{
			text: `#s=${SPACE.toUpperCase()}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}`,
		},
		{ error: "invalid-input" },
		"s is lowercase hex.",
	],
	[
		"invite link: refuse a 31-byte genesis",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fixed("short genesis", 31))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}`,
		},
		{ error: "invalid-input" },
		"g is 32 bytes.",
	],
	[
		"invite link: refuse a non-canonical secret",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${nonCanonical(toBase64url(fromHex(SECRET)))}`,
		},
		{ error: "invalid-input" },
		"The last character sets a padding bit, so the text is not the one spelling.",
	],
]
