import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** A re-sign may not be replayed from before its entry, and a re-added member is no concern of the next rotate. */
export async function causeReplayCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"a re-sign signed before the key change it follows",
			"cause-14",
			11,
			"acc-dee",
			"acc-dee",
			10,
			10,
			"dee's key changed at entry 11. A re-sign signed at head 10, before it, is a replay. valid false.",
		),
		causeCase(
			"a re-sign signed at the key change's own head",
			"cause-14",
			11,
			"acc-dee",
			"acc-dee",
			10,
			11,
			"The new change is signed at head 11, no older than the entry. valid true.",
		),
		causeCase(
			"a rotate after a leaver is added again",
			"rejoin",
			4,
			"acc-ana",
			"acc-bo",
			3,
			4,
			"bo left at entry 2 and was added at 3, so the rotate at 4 does not concern bo. valid false.",
		),
	])
}
