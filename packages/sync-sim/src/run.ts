import type { FinalReport } from "./checks-final"
import { finalChecks } from "./checks-final"
import { tickChecks } from "./checks-tick"
import { SALT } from "./constants"
import type { Event } from "./events"
import { executeEvent } from "./execute"
import { generate } from "./generate"
import { stream } from "./random"
import { settle } from "./settle"
import { createSim } from "./sim"
import { startTick } from "./sim-tick"
import { addFailure, type Sim } from "./sim-types"
import type { Bug, RunResult, Stats, Trace } from "./types"

/** A run from its seed: each tick draws an event from the events stream, and the trace records what ran. */
export function runSeed(seed: number, ticks: number, bug?: Bug): RunResult {
	const rng = stream(seed, SALT.events)
	return simulate(seed, ticks, bug, (sim) => generate(sim, rng))
}

/** A replay of a trace: its events run at their ticks. The settle stream still comes from the seed. */
export function runTrace(trace: Trace, bug: Bug | undefined = trace.bug): RunResult {
	const byTick = new Map(trace.events.map((event) => [event.tick, event]))
	return simulate(trace.seed, trace.ticks, bug, (sim) => byTick.get(sim.tick))
}

function simulate(
	seed: number,
	ticks: number,
	bug: Bug | undefined,
	pick: (sim: Sim) => Event | undefined,
): RunResult {
	const sim = createSim(seed, bug)
	const events: Event[] = []
	let report: FinalReport | undefined
	try {
		for (let step = 0; step < ticks; step++) {
			startTick(sim)
			const event = pick(sim)
			if (event !== undefined) {
				events.push(event)
				executeEvent(sim, event)
			}
			tickChecks(sim)
		}
		if (!settle(sim, stream(seed, SALT.settle))) {
			addFailure(
				sim,
				"did-not-settle",
				`no quiet state after the settle rounds, at tick ${sim.tick}`,
			)
		}
		report = finalChecks(sim)
	} catch (error) {
		addFailure(sim, "exception", error instanceof Error ? error.message : String(error))
	}
	const trace: Trace = { seed, ticks, events, ...(bug === undefined ? {} : { bug }) }
	return {
		ok: sim.failures.length === 0,
		failures: [...sim.failures],
		trace,
		stats: statsOf(sim, report),
		hashes: report?.hashes ?? [],
	}
}

function statsOf(sim: Sim, report: FinalReport | undefined): Stats {
	return {
		events: { ...sim.counts },
		appended: { ...sim.appended },
		membersLost: sim.membersLost,
		faults: { ...sim.net.stats },
		holds: sim.devices.reduce((sum, device) => sum + device.holdsDetected, 0),
		quarantines: sim.devices.reduce((sum, device) => sum + device.quarantines, 0),
		conflicts: sim.relay.counts.conflicts,
		realTies: sim.realTies,
		restores: sim.restoresMatched,
		resigned: sim.resigned,
		evictions: sim.evictions,
		approveRefused: sim.approveRefused,
		convergent: report?.convergent ?? 0,
		excluded: report?.excluded ?? 0,
	}
}
