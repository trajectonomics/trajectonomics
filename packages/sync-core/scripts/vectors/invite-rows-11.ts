import type { Row } from "./invite-check"

export const INVITE_ROWS_11: readonly Row[] = [
	[
		"invites response: a null in the list",
		"wire-invites-response",
		{ invites: [null] },
		{ ok: false, code: "not-an-object", field: "invite" },
		"Each entry is an object.",
	],
	[
		"join status: pending",
		"wire-join-status",
		{ status: "pending" },
		{ ok: true },
		"The one status a waiting invitee sees.",
	],
	[
		"join status: accepted is not a status",
		"wire-join-status",
		{ status: "accepted" },
		{ ok: false, code: "bad-field", field: "status" },
		"Only pending is listed.",
	],
	[
		"join status: an extra field",
		"wire-join-status",
		{ status: "pending", received_at: 1 },
		{ ok: false, code: "unknown-field", field: "status" },
		"Exactly one field.",
	],
]
