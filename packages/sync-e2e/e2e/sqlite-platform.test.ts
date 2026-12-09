import { describe, test } from "bun:test"
import { journeys } from "./journeys"
import { runJourney } from "./run-journey"

/** A journey runs real processes and a real relay on a shared machine, so it gets a generous limit. */
const JOURNEY_TIMEOUT_MS = 600_000

/**
 * Platform mode runs one journey only: it is enough to prove that a phone works with a platform token,
 * turning Sync on and joining a second phone under it. `openjot-edit-shows-in-openretire-balance` joins
 * this list when it enters `journeys/index.ts` (see the `account_name_taken` finding there).
 */
describe("sqlite relay in platform mode: the sync journeys", () => {
	for (const journey of journeys.filter(
		(candidate) => candidate.name === "recovery-key-and-second-phone",
	)) {
		test(journey.name, () => runJourney(journey, "sqlite-platform"), JOURNEY_TIMEOUT_MS)
	}
})
