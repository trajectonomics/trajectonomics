import { fromHex, toBase64url } from "../../src/index"
import type { Row } from "./invite-check"
import { GENESIS, INVITER, SECRET, SPACE } from "./invite-fixtures"

export const INVITE_ROWS_7: readonly Row[] = [
	[
		"invite link: refuse r with a path",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("https://relay.example.org/v1")}`,
		},
		{ error: "invalid-input" },
		"A relay is an origin.",
	],
	[
		"invite link: refuse r with an uppercase host",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("https://Relay.example.org")}`,
		},
		{ error: "invalid-input" },
		"The host is lowercase.",
	],
	[
		"invite link: refuse r with the default https port",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("https://relay.example.org:443")}`,
		},
		{ error: "invalid-input" },
		"443 is the default for https.",
	],
	[
		"invite link: refuse r equal to the default relay",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("https://sync.trajectonomics.com")}`,
		},
		{ error: "invalid-input" },
		"The default relay is written by leaving r out.",
	],
	[
		"invite link: refuse http to a public host",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("http://relay.example.org:8787")}`,
		},
		{ error: "invalid-input" },
		"http is only for loopback.",
	],
	[
		"invite link: refuse http to loopback without a port",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}&r=${encodeURIComponent("http://localhost")}`,
		},
		{ error: "invalid-input" },
		"A loopback http relay names its port.",
	],
	[
		"invite link: refuse a bad percent escape",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=%E0%A4%A&k=${toBase64url(fromHex(SECRET))}`,
		},
		{ error: "invalid-input" },
		"The escape is malformed.",
	],
	[
		"invite link: refuse a missing account",
		"invite-link-parse",
		{ text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&k=${toBase64url(fromHex(SECRET))}` },
		{ error: "invalid-input" },
		"a is required.",
	],
	[
		"invite link: refuse a second fragment",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}#x`,
		},
		{ error: "invalid-input" },
		"A raw # is not a link.",
	],
]
