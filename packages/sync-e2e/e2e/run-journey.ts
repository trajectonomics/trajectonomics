import type { RelayKind } from "../src/relay"
import { createWorld } from "../src/world"
import type { Journey } from "./journeys/journey"

/**
 * Runs one journey in a fresh world of `relayKind`. The privacy search runs whatever the journey did, and when
 * both fail, the error reports both, so the search never hides the journey's own failure.
 */
export async function runJourney(journey: Journey, relayKind: RelayKind): Promise<void> {
	const phoneBin = process.env["SYNC_PHONE_BIN"]
	if (phoneBin === undefined || phoneBin === "") {
		throw new Error("SYNC_PHONE_BIN is not set: run the journeys with `bun run e2e`")
	}
	const cliBin = process.env["OPENRETIRE_BIN"]
	const world = await createWorld({
		relayKind,
		phoneBin,
		...(cliBin === undefined || cliBin === "" ? {} : { cliBin }),
	})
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
