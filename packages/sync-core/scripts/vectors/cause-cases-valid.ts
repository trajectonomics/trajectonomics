import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The cases a cause may pass: each of the four kinds, and each restore by an owner or admin. */
export async function causeValidCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"remove of cam",
			7,
			"acc-ana",
			"acc-cam",
			"Entry 7 is a remove written by the owner, and it concerns cam, the record's previous author. A re-sign of cam's records is valid: true.",
		),
		causeCase(
			"demoting set-role of bo",
			6,
			"acc-al",
			"acc-bo",
			"Entry 6 is a set-role written by admin al that takes bo from writer to reader, which is demoting, and it concerns bo. valid true.",
		),
		causeCase(
			"rotate after the leave of zed",
			10,
			"acc-al",
			"acc-zed",
			"Entry 10 is a rotate by al, and entry 9 just before it is zed's leave. The rotate concerns zed, the one who left. valid true.",
		),
		causeCase(
			"key change of bo",
			11,
			"acc-al",
			"acc-bo",
			"Entry 11 is a key-change written by al for bo. It concerns bo, so valid true.",
		),
		causeCase(
			"restore by the owner",
			"restore",
			"acc-ana",
			"acc-bo",
			"A restore is valid when the pusher is the owner at the head. ana is the owner. valid true.",
		),
		causeCase(
			"restore by an admin",
			"restore",
			"acc-al",
			"acc-bo",
			"al is an admin at the head, and an admin may restore. valid true.",
		),
	])
}
