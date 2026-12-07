import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** The valid log, replayed to the state after every entry, and then as a whole for its space. */
export async function validLogCases(): Promise<VectorCase[]> {
	return casesOf([
		[
			"valid log: genesis, writer, reader, demotion, removal, leave, rotate, key change, transfer",
			"log-trace",
			{ entries: { log: "valid" } },
			"Entry 0 starts epoch 1. Entry 3 takes a right away (epoch 2), entry 4 removes (3), entry 5 leaves acc-bo in rotationPending, entry 7 rotates (4) and clears it. Entry 8 is a key change with no epoch. Entry 9 transfers ownership to dee.",
		],
		replayCase(
			"valid log replays to its last state for its space",
			"valid",
			"Ends at n 9: owner acc-dee, epoch 4.",
		),
		[
			"a log for another space is refused at its first entry",
			"log-replay",
			{ entries: { log: "valid" }, spaceId: "00".repeat(16) },
			"The genesis names another space: wrong-space at 0.",
		],
	])
}
