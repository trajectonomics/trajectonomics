import { DRIFT_LIMIT_MINUTES, TICK_MS } from "./constants"
import type { Event, EventKind } from "./events"
import { chooseCrash, chooseDevice, chooseDeviceSpace } from "./generate-devices"
import { chooseEdit, chooseTie } from "./generate-events"
import { chooseMember } from "./generate-member"
import { chooseRestore } from "./generate-restore"
import { chance, int, pick } from "./random"
import type { Sim } from "./sim-types"

/** The starting weights, in percent. The rest is idle. Tune these, never the seeds or the ticks (ADR 0008). */
const WEIGHTS: ReadonlyArray<readonly [EventKind, number]> = [
	["edit", 2],
	["tie", 1],
	["push", 2],
	["pull", 4],
	["offline", 2],
	["online", 4],
	["crash", 1],
	["clone", 0.1],
	["drift", 0.6],
	["decide", 3],
	["sync-device", 1],
	["member", 0.4],
	["restore", 0.15],
]

/**
 * Draws one event for the current tick from the events stream, looking at the world so most events
 * apply. Every choice goes into the event, so the trace is the whole record of the run.
 */
export function generate(sim: Sim, rng: () => number): Event {
	const draw = rng() * 100
	let cumulative = 0
	for (const [kind, weight] of WEIGHTS) {
		cumulative += weight
		if (draw < cumulative) return choose(kind, sim, rng) ?? { tick: sim.tick, kind: "idle" }
	}
	return { tick: sim.tick, kind: "idle" }
}

type Chooser = (sim: Sim, rng: () => number) => Event | undefined

const CHOOSERS: Record<EventKind, Chooser> = {
	edit: chooseEdit,
	tie: chooseTie,
	push: (sim, rng) => chooseDeviceSpace(sim, rng, "push"),
	pull: (sim, rng) => chooseDeviceSpace(sim, rng, "pull"),
	"sync-device": (sim, rng) => chooseDeviceSpace(sim, rng, "sync-device"),
	offline: (sim, rng) => chooseDevice(sim, rng, "offline", (d) => d.online),
	online: (sim, rng) => chooseDevice(sim, rng, "online", (d) => !d.online),
	crash: chooseCrash,
	clone: (sim, rng) => (sim.clones < 2 ? chooseDevice(sim, rng, "clone", () => true) : undefined),
	drift: (sim, rng) => {
		const device = pick(rng, sim.devices)
		const minutes = int(rng, 2 * DRIFT_LIMIT_MINUTES + 1) - DRIFT_LIMIT_MINUTES
		return { tick: sim.tick, kind: "drift", device: device.index, ms: minutes * TICK_MS }
	},
	decide: (sim, rng) => {
		const holder = sim.devices.filter((d) => [...d.spaces.values()].some((s) => s.held.length > 0))
		if (holder.length === 0) return undefined
		const device = pick(rng, holder)
		return { tick: sim.tick, kind: "decide", device: device.index, approve: chance(rng, 0.5) }
	},
	member: chooseMember,
	restore: chooseRestore,
	idle: () => undefined,
}

function choose(kind: EventKind, sim: Sim, rng: () => number): Event | undefined {
	return CHOOSERS[kind](sim, rng)
}
