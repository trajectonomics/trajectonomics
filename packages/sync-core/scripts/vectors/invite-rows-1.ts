import type { Row } from "./invite-check"
import { INVITEE, NONCE, OTHER_SECRET, SECRET, SPACE } from "./invite-fixtures"
import { publicKeysOf } from "./log-people"

export const INVITE_ROWS_1: readonly Row[] = [
	// Ids (ADR 0010, decision 1).
	[
		"invite id of a fixed secret",
		"invite-id",
		{ secret: SECRET },
		{ answers: true },
		"The first 16 bytes of SHA-256 over the invite id label and the secret.",
	],
	[
		"invite id of another secret",
		"invite-id",
		{ secret: OTHER_SECRET },
		{ answers: true },
		"A second secret, with its own id.",
	],
	// Join requests (ADR 0010, decision 3).
	[
		"join request: a Thai name",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "สมชาย",
			random: NONCE,
		},
		{ answers: true },
		"The name is NFC Thai text, 5 code points.",
	],
	[
		"join request: a one-code-point name",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "A",
			random: NONCE,
		},
		{ answers: true },
		"The shortest name the rule allows.",
	],
	[
		"join request: a 64-code-point name",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "a".repeat(64),
			random: NONCE,
		},
		{ answers: true },
		"The longest name the rule allows.",
	],
	[
		"join request: a 65-code-point name",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "a".repeat(65),
			random: NONCE,
		},
		{ error: "invalid-input" },
		"One code point over the limit.",
	],
]
