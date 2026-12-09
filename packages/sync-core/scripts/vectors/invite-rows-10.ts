import { fromHex, inviteIdOf, toHex } from "../../src/index"
import type { Row } from "./invite-check"
import { INVITER, SECRET } from "./invite-fixtures"
import { valid } from "./invite-values"

export const INVITE_ROWS_10: readonly Row[] = [
	[
		"invites response: an invite with no request",
		"wire-invites-response",
		{
			invites: [
				{
					invite_id: toHex(inviteIdOf(fromHex(SECRET))),
					role: "writer",
					expires_at: 1_800_000_000_000,
					created_by: INVITER,
					request: null,
				},
			],
		},
		{ ok: true },
		"A listed invite awaiting its invitee.",
	],
	[
		"invites response: an invite with a request",
		"wire-invites-response",
		{
			invites: [
				{
					invite_id: toHex(inviteIdOf(fromHex(SECRET))),
					role: "admin",
					expires_at: 1_800_000_000_000,
					created_by: INVITER,
					request: { ...valid, received_at: 1_799_000_000_000 },
				},
			],
		},
		{ ok: true },
		"A request with the relay's receipt time.",
	],
	[
		"invites response: twenty-one invites",
		"wire-invites-response",
		{
			invites: Array.from({ length: 21 }, () => ({
				invite_id: toHex(inviteIdOf(fromHex(SECRET))),
				role: "reader",
				expires_at: 5,
				created_by: INVITER,
				request: null,
			})),
		},
		{ ok: false, code: "too-many-invites", field: "invites" },
		"A space holds at most 20 open invites.",
	],
	[
		"invites response: invites is not a list",
		"wire-invites-response",
		{ invites: "none" },
		{ ok: false, code: "bad-field", field: "invites" },
		"The field is an array.",
	],
	[
		"invites response: a received time of zero",
		"wire-invites-response",
		{
			invites: [
				{
					invite_id: toHex(inviteIdOf(fromHex(SECRET))),
					role: "reader",
					expires_at: 5,
					created_by: INVITER,
					request: { ...valid, received_at: 0 },
				},
			],
		},
		{ ok: false, code: "bad-integer", field: "received_at" },
		"received_at is positive.",
	],
]
