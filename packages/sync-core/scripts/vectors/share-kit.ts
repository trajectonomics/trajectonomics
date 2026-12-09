import { toBase64url, toHex } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed } from "./helpers"
import { ACCOUNT, OK, type Row, refused } from "./share-fixtures"

/** A kit id, as the record ids name it, and the kit's record (ADR 0012, decision 8). */
const KIT_ID = toHex(fixed("emergency kit id", 16))
const KIT = { kit_id: KIT_ID, name: "Emergency kit", created_at: 1_800_000_000_000 }

/** `sync.kit`, and the emergency kind of `sync.joined` (ADR 0012, decisions 2 and 8). */
export const KIT_ROWS: readonly Row[] = [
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
