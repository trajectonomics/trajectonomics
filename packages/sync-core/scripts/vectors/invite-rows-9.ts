import { concat, toBase64url } from "../../src/index"
import { fixed } from "./helpers"
import { nonCanonical } from "./invite-builders"
import type { Row } from "./invite-check"
import { INVITEE } from "./invite-fixtures"
import { base, validCard, validMac } from "./invite-values"
import { publicKeysOf } from "./log-people"

export const INVITE_ROWS_9: readonly Row[] = [
	[
		"join request: a padded mac",
		"wire-join-request",
		base({ mac: `${validMac}=` }),
		{ ok: false, code: "bad-length", field: "mac" },
		"The padding makes the text the wrong length.",
	],
	[
		"join request: a card of 40 bytes",
		"wire-join-request",
		base({ card: toBase64url(fixed("tiny card", 40)) }),
		{ ok: false, code: "bad-length", field: "card" },
		"A card is at least 41 bytes.",
	],
	[
		"join request: a card of 385 bytes",
		"wire-join-request",
		base({ card: toBase64url(fixed("long card", 385)) }),
		{ ok: false, code: "bad-length", field: "card" },
		"A card is at most 384 bytes.",
	],
	[
		"join request: a card with suite byte 2",
		"wire-join-request",
		base({ card: toBase64url(concat(Uint8Array.of(2), fixed("suite two", 60))) }),
		{ ok: false, code: "bad-field", field: "card" },
		"The first byte is the suite byte 0x01.",
	],
	[
		"join request: a card that is not canonical",
		"wire-join-request",
		base({ card: nonCanonical(validCard) }),
		{ ok: false, code: "bad-encoding", field: "card" },
		"The last character sets a padding bit.",
	],
	[
		"join request: an uppercase public key",
		"wire-join-request",
		base({
			public_keys: { ...publicKeysOf("bo"), x25519: publicKeysOf("bo").x25519.toUpperCase() },
		}),
		{ ok: false, code: "bad-encoding", field: "x25519" },
		"Keys are lowercase hex.",
	],
	[
		"join request: an extra key in the keys",
		"wire-join-request",
		base({ public_keys: { ...publicKeysOf("bo"), kem: "00" } }),
		{ ok: false, code: "unknown-field", field: "public_keys" },
		"Exactly x25519 and ed25519.",
	],
	[
		"join request: an empty account id",
		"wire-join-request",
		base({ account_id: "" }),
		{ ok: false, code: "bad-field", field: "account_id" },
		"An account id is not empty.",
	],
	[
		"join request: a missing mac",
		"wire-join-request",
		{ account_id: INVITEE, public_keys: publicKeysOf("bo"), card: validCard },
		{ ok: false, code: "missing-field", field: "request" },
		"All four fields are required.",
	],
	[
		"invites response: no invites",
		"wire-invites-response",
		{ invites: [] },
		{ ok: true },
		"An empty list is a valid answer.",
	],
]
