import type { Event, EventKind, EventOf } from "./events"
import {
	executeClone,
	executeCrash,
	executeDecide,
	executeDevice,
	executeSpace,
} from "./execute-device"
import { executeEdit, executeTie } from "./execute-edit"
import { executeMember } from "./execute-member"
import { executeRestore } from "./execute-restore"
import type { Sim } from "./sim-types"

type Executor<K extends EventKind> = (sim: Sim, event: EventOf<K>) => void

/** One executor per event kind. A new kind joins `Event` and gets its entry here (the Stage 2 seam). */
const EXECUTORS: { readonly [K in EventKind]: Executor<K> } = {
	edit: executeEdit,
	tie: executeTie,
	restore: executeRestore,
	member: executeMember,
	push: executeSpace,
	pull: executeSpace,
	"sync-device": executeSpace,
	offline: (sim, event) => executeDevice(sim, event.device, false),
	online: (sim, event) => executeDevice(sim, event.device, true),
	crash: executeCrash,
	clone: executeClone,
	drift: (sim, event) => {
		const device = sim.devices[event.device]
		if (device !== undefined) device.drift = event.ms
	},
	decide: executeDecide,
	idle: () => undefined,
}

/** Runs one event. A no-op when its device cannot take it (offline, nothing held); the count still records it. */
export function executeEvent(sim: Sim, event: Event): void {
	sim.counts[event.kind] = (sim.counts[event.kind] ?? 0) + 1
	const run = EXECUTORS[event.kind] as (sim: Sim, event: Event) => void
	run(sim, event)
}
