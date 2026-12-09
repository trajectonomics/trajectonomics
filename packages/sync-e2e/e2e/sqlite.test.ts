import { describe, test } from "bun:test"
import { createWorld } from "../src/world"
import { journeys } from "./journeys"
import type { Journey } from "./journeys/journey"

/** A journey runs real processes and a real relay on a shared machine, so it gets a generous limit. */
const JOURNEY_TIMEOUT_MS = 600_000

describe("sqlite relay: the sync journeys", () => {
	for (const journey of journeys) {
		test(journey.name, () => runJourney(journey), JOURNEY_TIMEOUT_MS)
	}
})

/**
 * Runs one journey in a fresh world. The privacy search runs whatever the journey did, and when both
 * fail, the error reports both, so the search never hides the journey's own failure.
 */
async function runJourney(journey: Journey): Promise<void> {
	const phoneBin = process.env["SYNC_PHONE_BIN"]
	if (phoneBin === undefined || phoneBin === "") {
		throw new Error("SYNC_PHONE_BIN is not set: run the journeys with `bun run e2e`")
	}
	const world = await createWorld({ relayKind: "sqlite", phoneBin })
	const journeyOutcome = await outcomeOf(() => journey.run(world))
	const finishOutcome = await outcomeOf(() => world.finish())
	if (journeyOutcome !== undefined && finishOutcome !== undefined) {
		throw new Error(
			`${messageOf(journeyOutcome.error)}\n\nthe privacy search failed as well:\n${messageOf(finishOutcome.error)}`,
		)
	}
	if (journeyOutcome !== undefined) throw journeyOutcome.error
	if (finishOutcome !== undefined) throw finishOutcome.error
}

type Outcome = { readonly error: unknown }

async function outcomeOf(run: () => Promise<void>): Promise<Outcome | undefined> {
	try {
		await run()
		return undefined
	} catch (error) {
		return { error }
	}
}

function messageOf(error: unknown): string {
	return error instanceof Error ? (error.stack ?? error.message) : String(error)
}
