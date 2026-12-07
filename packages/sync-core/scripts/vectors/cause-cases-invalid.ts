import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The cases a cause must be refused: the wrong pusher, the wrong concern, a kind outside the four, a missing entry, and a cause that is not an integer or restore. */
export async function causeInvalidCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"restore by a reader",
			"restore",
			"acc-bo",
			"acc-bo",
			"bo became a reader at entry 6, so at the head bo is neither owner nor admin. valid false.",
		),
		causeCase(
			"restore by a removed member",
			"restore",
			"acc-cam",
			"acc-cam",
			"cam was removed at entry 7 and is not a member at the head. valid false.",
		),
		causeCase(
			"pusher did not write the entry",
			7,
			"acc-al",
			"acc-cam",
			"Entry 7 was written by ana, not by al. The pusher must have written the entry it cites, so valid false.",
		),
		causeCase(
			"previous author is not the concerned member",
			7,
			"acc-ana",
			"acc-bo",
			"Entry 7 concerns cam, but the record's previous author is bo. The cause concerns a different member, so valid false.",
		),
		causeCase(
			"an add is not a cause",
			2,
			"acc-ana",
			"acc-bo",
			"Entry 2 is an add, which is not one of the four kinds. valid false.",
		),
		causeCase(
			"a set-role that promotes",
			5,
			"acc-ana",
			"acc-dee",
			"Entry 5 raises dee from reader to writer, which takes no right away. A promotion is not a demoting set-role, so valid false.",
		),
		causeCase(
			"rotate not after a leave",
			12,
			"acc-ana",
			"acc-bo",
			"Entry 12 is a rotate, but the entry before it is a key-change, not a leave. So it concerns no one, and valid false.",
		),
		causeCase(
			"no such entry",
			99,
			"acc-ana",
			"acc-cam",
			"The log has 13 entries, numbered 0 to 12, so entry 99 does not exist. valid false.",
		),
		causeCase(
			"the genesis entry",
			0,
			"acc-ana",
			"acc-ana",
			"Genesis is not one of the four kinds, so it can be no cause. valid false.",
		),
		causeCase(
			"a cause that is not an integer",
			1.5,
			"acc-ana",
			"acc-bo",
			"An entry number must be a safe integer, and 1.5 is not one. valid false.",
		),
		causeCase(
			"a cause that is text",
			"soon",
			"acc-ana",
			"acc-bo",
			'A cause is an entry number or restore, and "soon" is neither. valid false.',
		),
	])
}
