import { fromHex, toBase64url } from "../../src/index"
import type { Row } from "./invite-check"
import { GENESIS, INVITER, LINK_RELAY, SECRET, SPACE } from "./invite-fixtures"

export const INVITE_ROWS_5: readonly Row[] = [
	// Links (ADR 0010, decision 2).
	[
		"invite link: the default relay is left out",
		"invite-link-format",
		{ spaceId: SPACE, genesis: GENESIS, inviter: INVITER, secret: SECRET },
		{ answers: true },
		"No r for the default relay.",
	],
	[
		"invite link: another relay is written",
		"invite-link-format",
		{ spaceId: SPACE, genesis: GENESIS, inviter: INVITER, secret: SECRET, relay: LINK_RELAY },
		{ answers: true },
		"r names the inviter's relay.",
	],
	[
		"invite link: an account id that needs percent-encoding",
		"invite-link-format",
		{ spaceId: SPACE, genesis: GENESIS, inviter: "acc bo/1", secret: SECRET },
		{ answers: true },
		"The space and slash are percent-encoded once.",
	],
	[
		"invite link: a loopback relay with a port",
		"invite-link-format",
		{
			spaceId: SPACE,
			genesis: GENESIS,
			inviter: INVITER,
			secret: SECRET,
			relay: "http://localhost:8787",
		},
		{ answers: true },
		"http is allowed to loopback with an explicit port.",
	],
	[
		"invite link: parse a full link",
		"invite-link-parse",
		{
			text: `https://trajectonomics.com/join#s=${SPACE}&g=${toBase64url(fromHex(GENESIS))}&a=${INVITER}&k=${toBase64url(fromHex(SECRET))}`,
		},
		{ answers: true },
		"Anything before the fragment is ignored.",
	],
	[
		"invite link: parse a bare fragment with a relay",
		"invite-link-parse",
		{
			text: `#s=${SPACE}&a=${INVITER}&r=${encodeURIComponent(LINK_RELAY)}&k=${toBase64url(fromHex(SECRET))}&g=${toBase64url(fromHex(GENESIS))}`,
		},
		{ answers: true },
		"Keys in any order; r is decoded once.",
	],
]
