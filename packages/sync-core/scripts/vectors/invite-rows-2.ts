import type { Row } from "./invite-check"
import { INVITEE, NONCE, SECRET, SPACE } from "./invite-fixtures"
import { publicKeysOf } from "./log-people"

export const INVITE_ROWS_2: readonly Row[] = [
	[
		"join request: a control character",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "A\u0007B",
			random: NONCE,
		},
		{ error: "invalid-input" },
		"U+0007 is in Cc.",
	],
	[
		"join request: a right-to-left override",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "A‮B",
			random: NONCE,
		},
		{ error: "invalid-input" },
		"U+202E is in Cf.",
	],
	[
		"join request: a zero-width joiner",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "A‍B",
			random: NONCE,
		},
		{ error: "invalid-input" },
		"U+200D is in Cf.",
	],
	[
		"join request: a name that is not NFC",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: "é",
			random: NONCE,
		},
		{ error: "invalid-input" },
		"E followed by a combining acute is not the NFC form.",
	],
	[
		"join request: a name with a leading space",
		"join-request-make",
		{
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			publicKeys: publicKeysOf("bo"),
			name: " A",
			random: NONCE,
		},
		{ error: "invalid-input" },
		"A name has no edge white space.",
	],
]
