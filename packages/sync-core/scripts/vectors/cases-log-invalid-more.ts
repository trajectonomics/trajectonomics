import type { LogEntry } from "../../src/index"
import type { VectorCase } from "./helpers"
import { add, buildLog, genesis, remove, type Step } from "./log-builder"
import { casesOf } from "./ops"

const ZERO_SPACE = "00".repeat(16)

const base = (steps: Step[]): LogEntry[] => buildLog(steps)

/** The remaining invalid logs: a missing genesis, a second one, and rules about who and what. */
export async function invalidLogMoreCases(): Promise<VectorCase[]> {
	const genAna = genesis("ana")
	const bo = add("ana", "bo", "writer", "all", 1)
	return casesOf([
		[
			"invalid: a log with no genesis",
			"log-replay",
			{ entries: base([add("ana", "bo", "writer", "all", 1)]) },
			"The first entry must be genesis. Here the first entry is an add, so no-genesis at its n 0.",
		],
		[
			"invalid: a second genesis",
			"log-replay",
			{ entries: base([genAna, genesis("ana")]) },
			"Genesis comes only once. The second genesis chains correctly to entry 0, so it fails on its kind: genesis-misplaced at 1.",
		],
		[
			"invalid: an entry in another space",
			"log-replay",
			{ entries: base([genAna, { ...bo, spaceId: ZERO_SPACE }]) },
			"Entry 1 names a different space_id from the genesis, so it cannot be in this space's log: wrong-space at 1.",
		],
		[
			"invalid: an unknown author adds itself",
			"log-replay",
			{ entries: base([genAna, add("relay", "relay", "writer", "all", 1)]) },
			"A relay adds itself as a writer and signs with its own key. The relay is not a member, so unknown-author at 1. The relay cannot make its own signature check pass as a member's.",
		],
		[
			"invalid: an add that grants owner",
			"log-replay",
			{ entries: base([genAna, add("ana", "bo", "owner", "all", 1)]) },
			"Ownership moves only by transfer, so an add may not grant the owner role: bad-body at 1.",
		],
		[
			"invalid: a remove of a non-member",
			"log-replay",
			{ entries: base([genAna, remove("ana", "bo", 2)]) },
			"bo was never added, so the owner's remove has no target: bad-target at 1.",
		],
		[
			"invalid: an add without envelopes",
			"log-replay",
			{ entries: base([genAna, { ...bo, envelopes: false }]) },
			"An add must come with envelopes (ADR 0004 decision 2), so its envelopes_hash is required. This one has none: bad-envelopes-hash at 1.",
		],
	])
}
