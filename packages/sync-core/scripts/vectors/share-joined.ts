import { toBase64url } from "../../src/index"
import { FIX } from "./fixtures"
import { ACCOUNT, GENESIS, OK, type Row, refused } from "./share-fixtures"

const JOINED = { genesis: toBase64url(GENESIS), inviter: ACCOUNT, kind: "household" }

/** `sync.joined` (ADR 0010, decision 6): a space the person confirmed, under its space id. */
export const JOINED_ROWS: readonly Row[] = [
	[
		"joined: a household the person confirmed",
		"sync.joined",
		FIX.spaceId,
		JOINED,
		OK,
		"The genesis hash, the inviter and the kind.",
	],
	[
		"joined: a summary space",
		"sync.joined",
		FIX.spaceId,
		{ ...JOINED, kind: "summary" },
		OK,
		"A summary space is a kind too.",
	],
	[
		"joined: the id is a space id",
		"sync.joined",
		"ledger",
		JOINED,
		refused(["bad-field", "id"]),
		"The record is named by its space id, 32 lowercase hex.",
	],
	[
		"joined: the genesis is canonical base64url of 32 bytes",
		"sync.joined",
		FIX.spaceId,
		{ ...JOINED, genesis: `${JOINED.genesis.slice(0, -1)}B` },
		refused(["bad-field", "genesis"]),
		"A non-canonical last character is refused.",
	],
	[
		"joined: the inviter is an account id",
		"sync.joined",
		FIX.spaceId,
		{ ...JOINED, inviter: "" },
		refused(["bad-field", "inviter"]),
		"An empty account id is refused.",
	],
	[
		"joined: the kind is household or summary",
		"sync.joined",
		FIX.spaceId,
		{ ...JOINED, kind: "personal" },
		refused(["bad-field", "kind"]),
		"The personal space is never joined.",
	],
	[
		"joined: no other field",
		"sync.joined",
		FIX.spaceId,
		{ ...JOINED, role: "writer" },
		refused(["bad-field", "role"]),
		"The role comes from the log, not from the record.",
	],
]
