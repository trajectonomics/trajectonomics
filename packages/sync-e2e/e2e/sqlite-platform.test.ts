import { describe, test } from "bun:test"
import { journeys } from "./journeys"
import { runJourney } from "./run-journey"

/** A journey runs real processes and a real relay on a shared machine, so it gets a generous limit. */
const JOURNEY_TIMEOUT_MS = 600_000

/**
 * Platform mode runs two journeys only: enough to prove that a phone works with a platform token,
 * turning Sync on and joining a second phone under it, and that the CLI joins under it too.
 */
describe("sqlite relay in platform mode: the sync journeys", () => {
	for (const journey of journeys.filter(
		(candidate) =>
			candidate.name === "recovery-key-and-second-phone" ||
			candidate.name === "openjot-edit-shows-in-openretire-balance",
	)) {
		test(journey.name, () => runJourney(journey, "sqlite-platform"), JOURNEY_TIMEOUT_MS)
	}
})
