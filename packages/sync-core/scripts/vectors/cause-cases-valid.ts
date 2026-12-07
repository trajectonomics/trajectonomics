import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The cases a cause may pass: each of the four kinds, and each restore by an owner or admin. */
export async function causeValidCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"remove of cam",
			"cause-14",
			7,
			"acc-ana",
			"acc-cam",
			6,
			13,
			"The owner's remove of cam, concerning cam. valid true.",
		),
		causeCase(
			"demoting set-role of bo",
			"cause-14",
			6,
			"acc-al",
			"acc-bo",
			5,
			13,
			"al, an admin at head 13, takes writing from bo. valid true.",
		),
		causeCase(
			"rotate after the leave of zed",
			"cause-14",
			10,
			"acc-al",
			"acc-zed",
			9,
			13,
			"zed left at entry 9, so the rotate concerns zed. valid true.",
		),
		causeCase(
			"key change of dee by dee",
			"cause-14",
			11,
			"acc-dee",
			"acc-dee",
			10,
			13,
			"dee's own keys changed, and dee still writes at head 13. valid true.",
		),
		causeCase(
			"restore by the owner",
			"cause-14",
			"restore",
			"acc-ana",
			"acc-bo",
			0,
			13,
			"The owner may restore. valid true.",
		),
		causeCase(
			"restore by an admin",
			"cause-14",
			"restore",
			"acc-al",
			"acc-bo",
			0,
			13,
			"al is an admin at head 13. valid true.",
		),
		causeCase(
			"rotate after two leaves, the first",
			"leaves",
			5,
			"acc-ana",
			"acc-bo",
			4,
			5,
			"bo left at entry 2, before the add between the leaves. valid true.",
		),
		causeCase(
			"rotate after two leaves, the later",
			"leaves",
			5,
			"acc-ana",
			"acc-cam",
			4,
			5,
			"cam left at entry 4. valid true.",
		),
	])
}
