import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The refusals a re-sign meets at the head: a demoted admin, the key owner, the head order, and a rotate of a member who never left. */
export async function causeMoreCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"previous change signed at the entry's own head",
			"cause-14",
			7,
			"acc-ana",
			"acc-cam",
			7,
			13,
			"previousHeadN must be below the cause. valid false.",
		),
		causeCase(
			"a demoted admin's old set-role",
			"cause",
			6,
			"acc-al",
			"acc-bo",
			5,
			14,
			"al is a writer at head 14 (demoted). valid false.",
		),
		causeCase(
			"a demoted admin's old rotate",
			"cause",
			10,
			"acc-al",
			"acc-zed",
			9,
			14,
			"al is no admin at head 14. valid false.",
		),
		causeCase(
			"a demotion that keeps writing",
			"cause",
			14,
			"acc-ana",
			"acc-al",
			13,
			14,
			"admin to writer takes no writing away. valid false.",
		),
		causeCase(
			"a key change pushed by an admin",
			"cause-14",
			11,
			"acc-al",
			"acc-dee",
			10,
			13,
			"Only dee may push a key-change cause. valid false.",
		),
		causeCase(
			"a key change of someone else's keys",
			"cause-14",
			11,
			"acc-dee",
			"acc-al",
			10,
			13,
			"The previous author is al, not dee. valid false.",
		),
		causeCase(
			"a key change of a reader by that reader",
			"cause",
			13,
			"acc-bo",
			"acc-bo",
			12,
			14,
			"bo is a reader at the head. valid false.",
		),
		causeCase(
			"a rotate of a member who never left",
			"leaves",
			5,
			"acc-ana",
			"acc-dee",
			4,
			5,
			"dee never left. valid false.",
		),
	])
}
