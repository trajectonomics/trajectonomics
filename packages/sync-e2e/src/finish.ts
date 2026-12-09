import type { CliSetup } from "./cli"
import { databaseHaystacks, emptyProblems, haystacksOf } from "./haystacks"
import type { Issuer } from "./issuer"
import type { Phone } from "./phone"
import { findLeaks, type Needle } from "./privacy"
import type { RecordingProxy } from "./proxy"
import type { Relay } from "./relay"
import type { Sink } from "./sink"
import { removeTempDirs, tempDirs } from "./temp"

/** A phone as a journey holds it: its name, the phone, its recording proxy and the relay address it uses. */
export type PhoneSetup = {
	readonly name: string
	readonly phone: Phone
	readonly proxy: RecordingProxy
	readonly relayUrl: string
}

/** Everything a world holds, and what its privacy search reads or must stop. */
export type WorldState = {
	readonly relay: Relay
	readonly issuer: Issuer | undefined
	readonly sink: Sink
	readonly token: string
	readonly phones: PhoneSetup[]
	readonly clis: CliSetup[]
	readonly needles: Needle[]
	readonly memos: Needle[]
	readonly keep: boolean
}

/**
 * Stops the relay so its files settle, searches every haystack for every needle, checks that the sink
 * got nothing, and runs the control. Then it stops every process and removes the scratch, whatever
 * the outcome. One error lists every problem by label, never by a needle's text.
 */
export async function finishWorld(state: WorldState): Promise<void> {
	try {
		await state.relay.stop()
		const problems = [
			...emptyProblems(state),
			...leakProblems(state),
			...sinkProblems(state),
			...controlProblems(state),
		]
		if (problems.length > 0)
			throw new Error(`the privacy search failed:\n  ${problems.join("\n  ")}`)
	} finally {
		await closeWorld(state)
	}
}

function leakProblems(state: WorldState): string[] {
	return findLeaks(state.needles, haystacksOf(state)).map(
		(leak) => `"${leak.needle}" is in ${leak.haystack}`,
	)
}

function sinkProblems(state: WorldState): string[] {
	const count = state.sink.records().length
	if (count === 0) return []
	return [
		`${count} connection(s) reached the sink: a device sent traffic that was not for the relay`,
	]
}

/**
 * The control. The world's first memo is the seed's tag name, which no journey edits or deletes, so it
 * must be in a phone's own database at the end. If it is not, the search could not have found a leak at
 * all, and a clean result would mean nothing.
 */
function controlProblems(state: WorldState): string[] {
	const [memo] = state.memos
	if (memo === undefined) return ["the control: no memo was written, so the search proves nothing"]
	const found = state.phones.some((setup) => findLeaks([memo], databaseHaystacks(setup)).length > 0)
	if (found) return []
	return [`the control: "${memo.label}" is in no phone database, so the search cannot be trusted`]
}

async function closeWorld(state: WorldState): Promise<void> {
	await Promise.allSettled([
		...state.phones.map((setup) => setup.proxy.stop()),
		...state.clis.map((setup) => setup.proxy.stop()),
		state.relay.stop(),
	])
	state.issuer?.stop()
	state.sink.stop()
	if (state.keep) {
		console.error(
			`sync-e2e: SYNC_E2E_KEEP=1, so these directories are kept: ${tempDirs().join(" ")}`,
		)
		return
	}
	removeTempDirs()
}
