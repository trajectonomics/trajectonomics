import type { Clock, RecordState } from "@trajectonomics/sync-core"
import { cloneDevice, createDevice, type Device } from "./device"
import { decide as decideDevice } from "./device-hold"
import { checkHoldsOf, checkTickOf, viewOf } from "./model-checks"
import { editOf, noteDeviceOf, recordIn } from "./model-edit"
import { actOn, drainedOf, quietOf, settleDecideOf } from "./model-settle"
import { crashOf, expireOf, pushIdOf, receiveOf, retryOf, syncOf } from "./model-tick"
import type { Reply } from "./relay"
import type { DeviceKind, FieldEdits, SimDevice, SpaceCopy } from "./seam"
import type { Sim } from "./sim-types"
import type { Bug } from "./types"
import type { DeviceSpec, World } from "./world"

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
	edit: (
		sim: Sim,
		space: number,
		type: string,
		id: string,
		fields: FieldEdits,
	) => Clock | undefined = (sim, space, type, id, fields) =>
		editOf(sim, this.model, space, type, id, fields)
	recordOf: (space: number, type: string, id: string) => RecordState | undefined = (
		space,
		type,
		id,
	) => recordIn(this.model, space, type, id)
	sync: (sim: Sim, space: number, kind: "push" | "pull") => void = (sim, space, kind) =>
		syncOf(sim, this.model, space, kind)
	noteDevice: (sim: Sim, space: number) => void = (sim, space) =>
		noteDeviceOf(sim, this.model, space)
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

/** A device of the world, as the model builds it from its spec (ADR 0008). */
export function createModelDevice(world: World, spec: DeviceSpec, bug: Bug | undefined): SimDevice {
	return new ModelSimDevice(createDevice(world, spec, bug))
}

/** The model device behind a `SimDevice`, for a test that reads or sets its state. Throws for any other kind. */
export function modelOf(sim: Sim, index: number): Device {
	const device = sim.devices[index]
	if (device instanceof ModelSimDevice) return device.model
	throw new Error(`device ${index} is not a model device`)
}
