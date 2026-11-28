// Whether a reread that changed its inputs still has a Snapshot whose dependent reads can be run again.
import type { Snapshot } from "../src/lib/contract"
import type { Changed } from "./run-reread"

/** Only the reads that depend on the changed inputs need running, on a Snapshot that is not behind. */
export function inputsStillReadable(
	changed: Changed,
	held: Snapshot | null,
	behind: boolean,
): held is Snapshot {
	return (changed.allowances || changed.chance) && held !== null && !behind
}
