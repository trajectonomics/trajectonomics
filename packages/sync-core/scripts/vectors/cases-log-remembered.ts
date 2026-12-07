import { entryHash, type LogEntry, toHex } from "../../src/index"
import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { VALID } from "./log-defs-chains"
import { casesOf } from "./ops"

const headAt = (n: number): string => toHex(entryHash(VALID[n] as LogEntry))

/** Replays against the head a device remembers: the honest log holds it, and a cut, rewound or replaced log does not. */
export async function rememberedLogCases(): Promise<VectorCase[]> {
	const remembered = { n: 9, head: headAt(9) }
	return casesOf([
		replayCase(
			"remembered head: the honest log holds it",
			"valid",
			"Entry 9 is still there with that head: ok.",
			{ remembered },
		),
		replayCase(
			"remembered head: a log cut after entry 4",
			"valid-5",
			"No entry 9 exists: forked at 9.",
			{ remembered },
		),
		replayCase(
			"remembered head: a log rewound to entry 7",
			"valid-8",
			"Entry 9 is missing from the older log: forked at 9.",
			{ remembered },
		),
		replayCase(
			"remembered head: a fresh genesis",
			"fresh",
			"A new genesis replays alone, but its entry 0 is not the one seen: forked at 0.",
			{ remembered: { n: 0, head: headAt(0) } },
		),
	])
}
