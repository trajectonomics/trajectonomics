import { fromHex, inviteIdOf, toBase64url, toHex } from "../../src/index"
import { fixed } from "./helpers"
import type { Row } from "./invite-check"
import { SECRET } from "./invite-fixtures"
import { base, valid } from "./invite-values"

export const INVITE_ROWS_8: readonly Row[] = [
	// Invite messages (ADR 0010, decision 4).
	[
		"invite create: a writer invite",
		"wire-invite-create",
		{
			invite_id: toHex(inviteIdOf(fromHex(SECRET))),
			role: "writer",
			expires_at: 1_800_000_000_000,
		},
		{ ok: true },
		"The invite id is 32 lowercase hex characters.",
	],
	[
		"invite create: emergency is not yet",
		"wire-invite-create",
		{
			invite_id: toHex(inviteIdOf(fromHex(SECRET))),
			role: "emergency",
			expires_at: 1_800_000_000_000,
		},
		{ ok: false, code: "bad-field", field: "role" },
		"emergency waits for #1358.",
	],
	[
		"invite create: an expiry of zero",
		"wire-invite-create",
		{ invite_id: toHex(inviteIdOf(fromHex(SECRET))), role: "reader", expires_at: 0 },
		{ ok: false, code: "bad-integer", field: "expires_at" },
		"The expiry is a positive integer.",
	],
	[
		"invite create: an uppercase invite id",
		"wire-invite-create",
		{
			invite_id: toHex(inviteIdOf(fromHex(SECRET))).toUpperCase(),
			role: "reader",
			expires_at: 5,
		},
		{ ok: false, code: "bad-encoding", field: "invite_id" },
		"The id is lowercase.",
	],
	[
		"invite create: an extra field",
		"wire-invite-create",
		{
			invite_id: toHex(inviteIdOf(fromHex(SECRET))),
			role: "reader",
			expires_at: 5,
			history: "all",
		},
		{ ok: false, code: "unknown-field", field: "invite" },
		"Exactly three fields.",
	],
	[
		"join request: a valid message",
		"wire-join-request",
		valid,
		{ ok: true },
		"A request the device sends.",
	],
	[
		"join request: a 31-byte mac",
		"wire-join-request",
		base({ mac: toBase64url(fixed("short mac", 31)) }),
		{ ok: false, code: "bad-length", field: "mac" },
		"The MAC length is checked before it is decoded.",
	],
]
