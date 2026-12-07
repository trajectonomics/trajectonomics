import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The causes that must be refused: the wrong pusher, the wrong concern, a kind outside the four, a missing entry, a bad number. */
export async function causeInvalidCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"restore by a reader",
			"cause",
			"restore",
			"acc-bo",
			"acc-bo",
			0,
			14,
			"bo is a reader at the head. valid false.",
		),
		causeCase(
			"restore by a removed member",
			"cause",
			"restore",
			"acc-cam",
			"acc-cam",
			0,
			14,
			"cam was removed at entry 7. valid false.",
		),
		causeCase(
			"pusher did not write the entry",
			"cause-14",
			7,
			"acc-al",
			"acc-cam",
			6,
			13,
			"Entry 7 was written by ana. valid false.",
		),
		causeCase(
			"previous author is not the concerned member",
			"cause-14",
			7,
			"acc-ana",
			"acc-bo",
			6,
			13,
			"Entry 7 concerns cam, not bo. valid false.",
		),
		causeCase(
			"an add is not a cause",
			"cause-14",
			2,
			"acc-ana",
			"acc-bo",
			1,
			13,
			"An add is not one of the kinds. valid false.",
		),
		causeCase(
			"a set-role that promotes",
			"cause-14",
			5,
			"acc-ana",
			"acc-dee",
			4,
			13,
			"A promotion takes no writing away. valid false.",
		),
		causeCase(
			"rotate not after a leave",
			"cause",
			12,
			"acc-ana",
			"acc-bo",
			11,
			14,
			"The entry before it is a key change, not a leave. valid false.",
		),
		causeCase(
			"a key-change that keeps the same signing key",
			"vouch-same-keys",
			3,
			"acc-cam",
			"acc-cam",
			2,
			3,
			"bo, an admin, wrote cam's keys back unchanged at entry 3, so no record needs re-signing. valid false.",
		),
	])
}
