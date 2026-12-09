import { toBase64url } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"
import { GENESIS, INVITE, INVITE_ID, OK, type Row, refused } from "./share-fixtures"

export const INVITE_ROWS: readonly Row[] = [
	// sync.invite (ADR 0010, decisions 1 and 6): the invite's space, secret, role, history and expiry.
	[
		"invite: a writer invite",
		"sync.invite",
		INVITE_ID,
		INVITE,
		OK,
		"The id is the id of the secret.",
	],
	[
		"invite: an id that is not the secret's",
		"sync.invite",
		"00".repeat(16),
		INVITE,
		refused(["bad-field", "id"]),
		"The id must equal inviteIdOf(secret).",
	],
	[
		"invite: a 31-byte secret",
		"sync.invite",
		INVITE_ID,
		{ ...INVITE, secret: toBase64url(fixed("short secret", 31)) },
		refused(["bad-field", "secret"]),
		"A secret is 32 bytes.",
	],
	[
		"invite: the emergency role",
		"sync.invite",
		INVITE_ID,
		{ ...INVITE, role: "emergency" },
		refused(["bad-field", "role"]),
		"emergency waits for #1358.",
	],
	[
		"invite: an unknown history",
		"sync.invite",
		INVITE_ID,
		{ ...INVITE, history: "some" },
		refused(["bad-field", "history"]),
		"all or from-now.",
	],
	[
		"invite: an expiry of zero",
		"sync.invite",
		INVITE_ID,
		{ ...INVITE, expires_at: 0 },
		refused(["bad-field", "expires_at"]),
		"A positive integer of milliseconds.",
	],
	[
		"invite: an uppercase space id",
		"sync.invite",
		INVITE_ID,
		{ ...INVITE, space_id: FIX.spaceId.toUpperCase() },
		refused(["bad-field", "space_id"]),
		"The space id is lowercase hex.",
	],
	// sync.ledger (ADR 0010, decision 7): the household space that holds the account's ledger.
	[
		"ledger: the pointer to a household",
		"sync.ledger",
		"ledger",
		{ space_id: FIX.spaceId, genesis: toBase64url(GENESIS) },
		OK,
		"The space id and the genesis hash.",
	],
	[
		"ledger: an id other than ledger",
		"sync.ledger",
		"household",
		{ space_id: FIX.spaceId, genesis: toBase64url(GENESIS) },
		refused(["bad-field", "id"]),
		"The record is named ledger.",
	],
	[
		"ledger: a non-canonical genesis",
		"sync.ledger",
		"ledger",
		{ space_id: FIX.spaceId, genesis: `${toBase64url(GENESIS).slice(0, -1)}B` },
		refused(["bad-field", "genesis"]),
		"The genesis is canonical base64url of 32 bytes.",
	],
]
