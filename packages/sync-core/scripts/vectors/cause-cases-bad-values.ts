import { causeCase } from "./cause-steps"
import type { VectorCase } from "./helpers"
import { casesOf } from "./ops"

/** The causes refused for their number or their text: no such entry, the genesis, a fraction, a word. */
export async function causeBadValueCases(): Promise<VectorCase[]> {
	return casesOf([
		causeCase(
			"no such entry",
			"cause-14",
			99,
			"acc-ana",
			"acc-cam",
			98,
			99,
			"The log has no entry 99. valid false.",
		),
		causeCase(
			"the genesis entry",
			"cause-14",
			0,
			"acc-ana",
			"acc-ana",
			0,
			13,
			"Genesis is none of the kinds. valid false.",
		),
		causeCase(
			"a cause that is not an integer",
			"cause-14",
			1.5,
			"acc-ana",
			"acc-bo",
			0,
			13,
			"1.5 is not a safe integer. valid false.",
		),
		causeCase(
			"a cause that is text",
			"cause-14",
			"soon",
			"acc-ana",
			"acc-bo",
			0,
			13,
			"A cause is a number or restore. valid false.",
		),
		causeCase(
			"a pusher with a lone surrogate is refused, not a failed check",
			"cause-14",
			7,
			"acc-\ud800",
			"acc-cam",
			6,
			13,
			"The pusher decodes as text before the check runs: a lone surrogate is invalid-input, so the answer is an error, not valid false.",
		),
	])
}
