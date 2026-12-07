import type { VectorCase } from "./helpers"
import {
	add,
	buildLog,
	genesis,
	keyChange,
	leave,
	remove,
	rotate,
	setRole,
	transfer,
} from "./log-builder"
import { casesOf } from "./ops"

/** The steps of the valid log: a writer demoted, a reader removed, a leave, a rotate, a key change and a transfer. */
export const VALID_STEPS = [
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	setRole("ana", "bo", "reader", 2),
	remove("ana", "cam", 3),
	leave("bo", 3),
	add("ana", "dee", "admin", "all", 3),
	rotate("dee", 4),
	keyChange("ana", "ana", "ana2", 4),
	transfer("ana", "dee", 4, "ana2"),
]

/** The valid log, replayed to the state after every entry. */
export async function validLogCases(): Promise<VectorCase[]> {
	return casesOf([
		[
			"valid log: genesis, writer, reader, demotion, removal, leave, rotate, key change, transfer",
			"log-trace",
			{ entries: buildLog(VALID_STEPS) },
			"Each entry is checked by hand. Entry 0 is the owner's genesis, which starts epoch 1 and carries key_commit. Entries 1 and 2 add members under the same epoch with history all. Entry 3 demotes a writer to reader, a right taken away, so epoch 2. Entry 4 removes a reader, so epoch 3. Entry 5 is a leave by a reader, which starts no epoch. Entry 6 adds an admin under the same epoch. Entry 7 is the admin's rotate after the leave, so epoch 4. Entry 8 is the owner's key change, signed with its old key, so no new epoch. Entry 9 hands ownership to dee, signed with the owner's new key, and the old owner becomes an admin. The last state has owner acc-dee and epoch 4.",
		],
	])
}
