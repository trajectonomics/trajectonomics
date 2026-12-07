import type { VectorCase } from "./helpers"
import { replayCase } from "./log-case"
import { casesOf } from "./ops"

/** The remaining invalid logs: a missing genesis, a second one, and rules about who may join and how. */
export async function invalidLogMoreCases(): Promise<VectorCase[]> {
	return casesOf([
		replayCase(
			"invalid: a log with no genesis",
			"no-genesis",
			"The first entry is an add, not genesis: no-genesis at 0.",
		),
		replayCase(
			"invalid: a second genesis",
			"second-genesis",
			"Genesis comes once: genesis-misplaced at 1.",
		),
		replayCase(
			"invalid: an unknown author adds itself",
			"unknown-author",
			"A relay that is not a member signs an add: unknown-author at 1.",
		),
		replayCase(
			"invalid: an add that grants owner",
			"owner-granted",
			"Ownership moves only by transfer: bad-body at 1.",
		),
		replayCase(
			"invalid: a non-owner adds an emergency member",
			"emergency-by-admin",
			"Only the owner adds an emergency member: forbidden at 2.",
		),
	])
}
