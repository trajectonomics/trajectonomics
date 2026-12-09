import type { VectorFile } from "./helpers"
import { checkedCases } from "./invite-check"
import { INVITE_ROWS_1 } from "./invite-rows-1"
import { INVITE_ROWS_2 } from "./invite-rows-2"
import { INVITE_ROWS_3 } from "./invite-rows-3"
import { INVITE_ROWS_4 } from "./invite-rows-4"
import { INVITE_ROWS_5 } from "./invite-rows-5"
import { INVITE_ROWS_6 } from "./invite-rows-6"
import { INVITE_ROWS_7 } from "./invite-rows-7"
import { INVITE_ROWS_8 } from "./invite-rows-8"
import { INVITE_ROWS_9 } from "./invite-rows-9"
import { INVITE_ROWS_10 } from "./invite-rows-10"
import { INVITE_ROWS_11 } from "./invite-rows-11"
import { INVITE_ROWS_12 } from "./invite-rows-12"

/** The invite file: the id, the join request's make, check and shape, the link's format and parse, and the invite messages. */
export async function inviteFile(): Promise<VectorFile> {
	return {
		note: "Invites and join requests (ADR 0010, decisions 1 to 4). An invite id is the first 16 bytes of SHA-256 over the invite id label and the 32-byte secret. A join request's MAC and card are keyed by the secret and bound to the space, the invite, the account and the keys. A check answers the first thing wrong: its shape, then its MAC, then its card. An invite link is parsed from its fragment. A wire answer is ok, or the first code and field refused.",
		cases: await checkedCases([
			...INVITE_ROWS_1,
			...INVITE_ROWS_2,
			...INVITE_ROWS_3,
			...INVITE_ROWS_4,
			...INVITE_ROWS_5,
			...INVITE_ROWS_6,
			...INVITE_ROWS_7,
			...INVITE_ROWS_8,
			...INVITE_ROWS_9,
			...INVITE_ROWS_10,
			...INVITE_ROWS_11,
			...INVITE_ROWS_12,
		]),
	}
}
