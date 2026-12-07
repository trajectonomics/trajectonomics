import { LEG_ACCOUNTS, NOTE_IDS, TXN_IDS } from "./constants"
import { roleAt } from "./device-role"
import type { Device } from "./device-types"
import type { Edit, Event, Leg } from "./events"
import { chance, int, pick } from "./random"
import { writes } from "./roles"
import type { Sim } from "./sim-types"

/** Whether a device's account writes in a space, at the device's own log head (ADR 0004). */
export function writerIn(sim: Sim, device: Device, space: number): boolean {
	const copy = device.spaces.get(space)
	return copy !== undefined && writes(roleAt(sim, device, copy))
}

/** The spaces a device's account belongs to at its own log head: the only ones it edits in. */
export function memberSpaces(sim: Sim, device: Device): number[] {
	return [...device.spaces.values()]
		.filter((copy) => roleAt(sim, device, copy) !== undefined)
		.map((copy) => copy.index)
}

export function chooseEdit(sim: Sim, rng: () => number): Event | undefined {
	const candidates = sim.devices.filter((d) => d.online && memberSpaces(sim, d).length > 0)
	if (candidates.length === 0) return undefined
	const device = pick(rng, candidates)
	const space = pick(rng, memberSpaces(sim, device))
	const txn = chance(rng, 0.6)
	const type = txn ? "ledger.transaction" : "note"
	const id = txn ? `t-${String(int(rng, TXN_IDS))}` : `n-${String(int(rng, NOTE_IDS))}`
	const edit = txn ? txnEdit(sim, rng) : noteEdit(sim, rng)
	return { tick: sim.tick, kind: "edit", device: device.index, space, type, id, edit }
}

function txnEdit(sim: Sim, rng: () => number): Edit {
	const draw = rng()
	if (draw < 0.45) return { op: "set", field: "memo", value: text(sim) }
	if (draw < 0.6) return { op: "set", field: "date", value: date(rng) }
	if (draw < 0.7) return { op: "set", field: "deleted", value: false }
	if (draw < 0.8) return { op: "delete" }
	return { op: "txn", date: date(rng), memo: text(sim), legs: legsOf(rng) }
}

function noteEdit(sim: Sim, rng: () => number): Edit {
	const draw = rng()
	if (draw < 0.7) return { op: "set", field: "body", value: text(sim) }
	if (draw < 0.85) return { op: "delete" }
	return { op: "set", field: "deleted", value: false }
}

export function chooseTie(sim: Sim, rng: () => number): Event | undefined {
	const space = int(rng, sim.world.spaces.length)
	const writers = sim.devices.filter(
		(d) => d.online && d.spaces.has(space) && writerIn(sim, d, space),
	)
	const first = writers.length === 0 ? undefined : pick(rng, writers)
	const second =
		first === undefined ? undefined : writers.find((d) => d !== first && d.drift === first.drift)
	if (first === undefined || second === undefined) return undefined
	const txn = chance(rng, 0.6)
	const type = txn ? "ledger.transaction" : "note"
	const id = txn ? `t-${String(int(rng, TXN_IDS))}` : `n-${String(int(rng, NOTE_IDS))}`
	const values: readonly [string, string] = [text(sim), text(sim)]
	return {
		tick: sim.tick,
		kind: "tie",
		space,
		type,
		id,
		field: txn ? "memo" : "body",
		first: first.index,
		second: second.index,
		values,
	}
}

export function text(sim: Sim): string {
	sim.texts += 1
	return `${sim.marker}${sim.texts}`
}

function date(rng: () => number): string {
	return `2026-01-${String(1 + int(rng, 28)).padStart(2, "0")}`
}

/** Two or three legs in THB that sum to zero, in satang (ADR 0008: every transaction balances). */
function legsOf(rng: () => number): Leg[] {
	const count = 2 + int(rng, 2)
	const amounts: number[] = []
	for (let index = 0; index < count - 1; index++) {
		amounts.push((1 + int(rng, 50_000)) * (chance(rng, 0.5) ? 1 : -1))
	}
	amounts.push(-amounts.reduce((sum, amount) => sum + amount, 0))
	return amounts.map((amount) => ({
		account: pick(rng, LEG_ACCOUNTS),
		amount: money(amount),
		currency: "THB",
	}))
}

export function money(satang: number): string {
	const sign = satang < 0 ? "-" : ""
	const absolute = Math.abs(satang)
	return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`
}
