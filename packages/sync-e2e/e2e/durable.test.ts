import { describe, test } from "bun:test"
import { journeys } from "./journeys"
import { runJourney } from "./run-journey"

/** A journey runs real processes and a real relay on a shared machine, so it gets a generous limit. */
const JOURNEY_TIMEOUT_MS = 600_000

describe("durable object relay: the sync journeys", () => {
	for (const journey of journeys.filter(
		(candidate) => candidate.relays === undefined || candidate.relays.includes("durable"),
	)) {
		test(journey.name, () => runJourney(journey, "durable"), JOURNEY_TIMEOUT_MS)
	}
})
