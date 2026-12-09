import type { RecordState } from "@trajectonomics/sync-core"
import { cloneDevice, type Device } from "./device"
import { dropCopyOf, owesResignIn } from "./device-evict"
import { decide as decideDevice } from "./device-hold"
import { joinOf, memberOf } from "./device-member"
import { restoreOf, takeRestoredReports } from "./device-restore"
import type { RestoredReport } from "./device-restore-types"
import type { EventOf } from "./events"
import { checkHoldsOf, checkTickOf, viewOf } from "./model-checks"
import { editOf, noteDeviceOf, recordIn } from "./model-edit"
import { actOn, drainedOf, quietOf, settleDecideOf } from "./model-settle"
import { crashOf, expireOf, pushIdOf, receiveOf, retryOf, syncOf } from "./model-tick"
import type { Reply } from "./relay"
import type { DeviceKind, SimDevice, SpaceCopy } from "./seam"
import type { Sim } from "./sim-types"

/**
 * A device of the model (ADR 0008), behind `SimDevice`. It holds the model's `Device` and only
 * delegates: each member calls the function that answered it before the seam, with the same arguments.
 */
export class ModelSimDevice implements SimDevice {
	readonly kind: DeviceKind = "model"
	readonly index: number
	readonly id: string
	readonly account: number

	constructor(readonly model: Device) {
		this.index = model.index
		this.id = model.id
		this.account = model.account
	}

	get drift(): number {
		return this.model.drift
	}
	set drift(value: number) {
		this.model.drift = value
	}
	get online(): boolean {
		return this.model.online
	}
	set online(value: boolean) {
		this.model.online = value
	}
	get restartAt(): number | undefined {
		return this.model.restartAt
	}
	set restartAt(value: number | undefined) {
		this.model.restartAt = value
	}
	get holdsDetected(): number {
		return this.model.holdsDetected
	}
	get quarantines(): number {
		return this.model.quarantines
	}

	spaces: () => readonly number[] = () => [...this.model.spaces.keys()]
	has: (space: number) => boolean = (space) => this.model.spaces.has(space)
	edit: SimDevice["edit"] = (sim, space, type, id, fields) =>
		editOf(sim, this.model, space, type, id, fields)
	recordOf(space: number, type: string, id: string): RecordState | undefined {
		return recordIn(this.model, space, type, id)
	}
	sync: (sim: Sim, space: number, kind: "push" | "pull") => void = (sim, space, kind) =>
		syncOf(sim, this.model, space, kind)
	noteDevice: (sim: Sim, space: number) => void = (sim, space) =>
		noteDeviceOf(sim, this.model, space)
	restore: (sim: Sim, space: number, toTick: number) => boolean = (sim, space, toTick) =>
		restoreOf(sim, this.model, space, toTick)
	member: (sim: Sim, event: EventOf<"member">) => boolean = (sim, event) =>
		memberOf(sim, this.model, event)
	join: (sim: Sim, space: number) => void = (sim, space) => joinOf(sim, this.model, space)
	epochsOf: (space: number) => readonly number[] = (space) =>
		[...(this.model.spaces.get(space)?.epochs ?? [])].sort((a, b) => a - b)
	owesRestore: (space: number) => boolean = (space) =>
		this.model.spaces.get(space)?.restore !== undefined
	owesResign: (space: number) => boolean = (space) => owesResignIn(this.model, space)
	evict: (space: number) => void = (space) => void dropCopyOf(this.model, space)
	takeRestored: () => readonly RestoredReport[] = () => takeRestoredReports(this.model)
	busy: () => boolean = () => this.model.outstanding !== undefined
	dirtyCount: (space: number) => number = (space) => this.model.spaces.get(space)?.dirty.size ?? 0
	holdsSomething: () => boolean = () =>
		[...this.model.spaces.values()].some((copy) => copy.held.length > 0)
	decide: (sim: Sim, approve: boolean) => void = (sim, approve) =>
		decideDevice(sim, this.model, approve, sim.tick)
	pushInFlight: () => string | undefined = () => pushIdOf(this.model)
	expire: (sim: Sim) => void = (sim) => expireOf(sim, this.model)
	receive: (sim: Sim, reply: Reply) => void = (sim, reply) => receiveOf(sim, this.model, reply)
	retry: (sim: Sim) => void = (sim) => retryOf(sim, this.model)
	crash: () => void = () => crashOf(this.model)
	clone: (sim: Sim, index: number) => SimDevice = (_sim, index) =>
		new ModelSimDevice(cloneDevice(this.model, index))
	settleAct: (sim: Sim, mayPush: boolean) => boolean = (sim, mayPush) =>
		actOn(sim, this.model, mayPush)
	pushing: () => boolean = () => this.model.outstanding?.op === "push"
	drained: (sim: Sim) => boolean = (sim) => drainedOf(sim, this.model)
	quiet: () => boolean = () => quietOf(this.model)
	settleDecide: (sim: Sim, rng: () => number, mayDeny: boolean) => void = (sim, rng, mayDeny) =>
		settleDecideOf(sim, this.model, rng, mayDeny)
	// The model reads `drift` directly, so the settle's clock shift needs no step of its own.
	shifted: (sim: Sim) => void = () => undefined
	view: (sim: Sim, space: number) => SpaceCopy = (sim, space) => viewOf(sim, this.model, space)
	checkTick: (sim: Sim) => void = (sim) => checkTickOf(sim, this.model)
	checkHolds: (sim: Sim) => void = (sim) => checkHoldsOf(sim, this.model)
	// The model holds no handles to free.
	close: () => void = () => undefined
}

export { createModelDevice, modelOf } from "./model-create"
