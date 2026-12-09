import { toBase64url, toHex } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"
import { ACCOUNT, OK, type Row, refused } from "./share-fixtures"

/** A trusted contact's card id and a kit id, both as the record ids name them (ADR 0012, decision 8). */
const KIT_ID = toHex(fixed("emergency kit id", 16))
const EMERGENCY = {
	account_id: ACCOUNT,
	name: "Ana",
	wait_days: 7,
	all_spaces: true,
	space_ids: [],
}
const KIT = { kit_id: KIT_ID, name: "Emergency kit", created_at: 1_800_000_000_000 }

/** `sync.emergency`, `sync.kit` and the emergency kind of `sync.joined` (ADR 0012, decision 8). */
export const EMERGENCY_ROWS: readonly Row[] = [
	[
		"emergency: all spaces, the default",
		"sync.emergency",
		ACCOUNT,
		EMERGENCY,
		OK,
		"A trusted contact covers every space the owner owns, so space_ids is empty.",
	],
	[
		"emergency: named spaces",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, all_spaces: false, space_ids: [FIX.spaceId] },
		OK,
		"With all_spaces false, space_ids lists 32-char hex space ids.",
	],
	[
		"emergency: all spaces with listed spaces is refused",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, all_spaces: true, space_ids: [FIX.spaceId] },
		refused(["bad-field", "space_ids"]),
		"space_ids must be empty when all_spaces is true.",
	],
	[
		"emergency: a space id that is not 32 hex is refused",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, all_spaces: false, space_ids: ["not-a-space"] },
		refused(["bad-field", "space_ids"]),
		"Each space id is 32 lowercase hex characters.",
	],
	[
		"emergency: a wait of zero days is refused",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, wait_days: 0 },
		refused(["bad-field", "wait_days"]),
		"wait_days is an integer from 1 to 30.",
	],
	[
		"emergency: a wait of 31 days is refused",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, wait_days: 31 },
		refused(["bad-field", "wait_days"]),
		"The upper bound is 30 days.",
	],
	[
		"emergency: a wait of 30 days is valid",
		"sync.emergency",
		ACCOUNT,
		{ ...EMERGENCY, wait_days: 30 },
		OK,
		"The upper bound itself is valid.",
	],
	[
		"emergency: the id must be the contact's account id",
		"sync.emergency",
		"ledger",
		EMERGENCY,
		refused(["bad-field", "id"]),
		"The record is named by the contact's account id.",
	],
	[
		"kit: a printed kit",
		"sync.kit",
		KIT_ID,
		KIT,
		OK,
		"A kit is named by its 16-byte id, with its display name and the creation time in ms.",
	],
	[
		"kit: a creation time of zero is valid",
		"sync.kit",
		KIT_ID,
		{ ...KIT, created_at: 0 },
		OK,
		"created_at is an integer of zero or more.",
	],
	[
		"kit: a negative creation time is refused",
		"sync.kit",
		KIT_ID,
		{ ...KIT, created_at: -1 },
		refused(["bad-field", "created_at"]),
		"created_at is an integer of zero or more.",
	],
	[
		"kit: the id must match the kit id",
		"sync.kit",
		FIX.spaceId,
		{ ...KIT, kit_id: KIT_ID },
		refused(["bad-field", "id"]),
		"The record is named by its kit id.",
	],
	[
		"joined: an emergency space the contact confirmed",
		"sync.joined",
		FIX.spaceId,
		{ genesis: toBase64url(fixed("genesis entry hash", 32)), inviter: ACCOUNT, kind: "emergency" },
		OK,
		"ADR 0012, decision 2: sync.joined kind gains emergency.",
	],
]
