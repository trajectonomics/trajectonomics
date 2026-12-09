import type { Clock, JsonValue, LogState, RecordState } from "@trajectonomics/sync-core"
import type { EventOf } from "./events"
import type { Reply } from "./relay"
import type { Sim } from "./sim-types"

/** What a device is. `model` is the TypeScript model (`device*.ts`); the OpenJot device joins it next. */
export type DeviceKind = "model"

/** One device's copy of a space, as the final checks read it: its records, how many are dirty, its replayed log. */
export type SpaceCopy = {
	readonly records: readonly RecordState[]
	readonly dirty: number
	readonly state: LogState | undefined
	/** The waiting changes it holds, by blind id (hex) and `seq`: a re-sign must have superseded them. */
	readonly waiting: readonly { readonly blind: string; readonly seq: number }[]
}

/** What a finished restore hands the checker: the re-stamped states, one per record it restored. */
export type RestoredReport = {
	readonly space: number
	readonly toTick: number
	readonly records: readonly RecordState[]
}

/** The fields one edit sets, each with its value, in the order their clocks are ticked. */
export type FieldEdits = ReadonlyArray<readonly [string, JsonValue]>

/**
 * A device as the simulator drives it (ADR 0008). The generic code (events, the tick, the settle and
 * the checks) reaches a device only through this interface. The model device (`model-seam.ts`) answers
 * each member by calling the functions that answered it before the seam, in the same order.
 */
export interface SimDevice {
	readonly kind: DeviceKind
	readonly index: number
	readonly id: string
	readonly account: number
	drift: number
	online: boolean
	restartAt: number | undefined
	readonly holdsDetected: number
	readonly quarantines: number
	/** The spaces the device holds, ascending: the order the model's map iterates in. */
	spaces(): readonly number[]
	has(space: number): boolean
	/** A local edit in a space. `undefined` when the device holds no copy of it. */
	edit(sim: Sim, space: number, type: string, id: string, fields: FieldEdits): Clock | undefined
	recordOf(space: number, type: string, id: string): RecordState | undefined
	/** Sends a push or a pull for a space. */
	sync(sim: Sim, space: number, kind: "push" | "pull"): void
	/** Writes the device's own `sync.device` record for a space. */
	noteDevice(sim: Sim, space: number): void
	/**
	 * Takes an owner restore of a space to `toTick`, stepping it at once when nothing is in flight.
	 * True when the device took it: it holds the space and owes no restore there.
	 */
	restore(sim: Sim, space: number, toTick: number): boolean
	/**
	 * Appends the membership entry a `member` event names, through the relay. True when the device
	 * took it: it is online, idle, holds the space and owes no restore there. False also when the
	 * draft is refused or an epoch key authoring needs is not held (`missing-key`).
	 */
	member(sim: Sim, event: EventOf<"member">): boolean
	/** Takes a copy of a space it has none of (an `add` joined it), as an empty copy. */
	join(sim: Sim, space: number): void
	/** The epochs whose keys this device holds for a space, ascending. */
	epochsOf(space: number): readonly number[]
	/** Whether the device owes a restore in a space. */
	owesRestore(space: number): boolean
	/** Whether the device owes a re-sign in a space. */
	owesResign(space: number): boolean
	/** Drops the device's copy of a space whole (eviction after learning it is no longer a member). */
	evict(space: number): void
	/** The reports of the restores this device has finished, clearing them as it hands them over. */
	takeRestored(): readonly RestoredReport[]
	/** Whether a request is in flight. */
	busy(): boolean
	dirtyCount(space: number): number
	holdsSomething(): boolean
	/** The person's answer to the device's oldest held pull. */
	decide(sim: Sim, approve: boolean): void
	/** The id of the push in flight, if one is. */
	pushInFlight(): string | undefined
	/** Drops the request in flight once it has waited past the timeout. */
	expire(sim: Sim): void
	/** An answer from the network. */
	receive(sim: Sim, reply: Reply): void
	/** The per-tick retry of the quarantined clocks. */
	retry(sim: Sim): void
	/** A crash loses the request in flight. The generic code sets `online` and `restartAt`. */
	crash(): void
	/** A clone: a new device at `index` with a copy of this one's state. */
	clone(sim: Sim, index: number): SimDevice
	/** One settle act for the device. Returns whether it sent a push. */
	settleAct(sim: Sim, mayPush: boolean): boolean
	/** Whether a push is in flight. */
	pushing(): boolean
	/** Whether the device has nothing in flight and has pushed what its writers hold dirty. */
	drained(sim: Sim): boolean
	/** Whether the device has no held pull and no quarantined clock. */
	quiet(): boolean
	/** Decides the device's held pulls, drawing from `rng` in the model's order. */
	settleDecide(sim: Sim, rng: () => number, mayDeny: boolean): void
	/** After the settle's 50-hour clock shift. */
	shifted(sim: Sim): void
	/** The device's copy of a space, as the final checks read it. */
	view(sim: Sim, space: number): SpaceCopy
	/** The device's checks after each tick. */
	checkTick(sim: Sim): void
	/** The hold check once settled. */
	checkHolds(sim: Sim): void
	/** Frees the device's handles. A no-op for the model. */
	close(): void
}
