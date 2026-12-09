import type { HistoryChange, SpaceStore, StoredChange } from "@trajectonomics/relay/core"
import type { RecordState } from "@trajectonomics/sync-core"
import { BASE_MS, TICK_MS } from "./constants"
import { isSync } from "./device-classify"
import { keyOf } from "./record-key"
import { storeOf } from "./relay"
import { decodeChange } from "./relay-decode"
import type { ExpectedVersion, Sim } from "./sim-types"

const PAGE = 1000

/**
 * The versions at `toTick` as the checker computes them from the relay's store, independently of the
 * device: for each blind id, the history row received at or before `toTick`'s time and replaced after
 * it. A record unchanged since `toTick` has no such row and is left as it is, as is a record created
 * after it (#1421's design). Each carries its floor, the greatest field clock of that blind id's
 * current row now. `sync.*` records are left out, as the device leaves them out.
 */
export function expectedVersions(
	sim: Sim,
	space: number,
	toTick: number,
): readonly ExpectedVersion[] {
	const toMs = BASE_MS + toTick * TICK_MS
	const store = storeOf(sim.relay, space)
	const current = allCurrent(store)
	const currentByBlind = new Map(current.map((row) => [row.blind_id, row]))
	const floors = new Map<string, string>()
	const versions: ExpectedVersion[] = []
	for (const [blind, row] of pickedRows(store, toMs)) {
		const state = decodeChange(sim.world, space, row)
		if (isSync(state)) continue
		versions.push({ state, floor: floorOf(sim, space, blind, currentByBlind, floors, state) })
	}
	return versions.sort((a, b) => {
		const left = keyOf(a.state.type, a.state.id)
		const right = keyOf(b.state.type, b.state.id)
		return left < right ? -1 : left > right ? 1 : 0
	})
}

/** The floor of one picked row: its current row's greatest field clock, its own when it has none. */
function floorOf(
	sim: Sim,
	space: number,
	blind: string,
	currentByBlind: ReadonlyMap<string, StoredChange>,
	floors: Map<string, string>,
	state: RecordState,
): string {
	const known = floors.get(blind)
	if (known !== undefined) return known
	const current = currentByBlind.get(blind)
	const floor = greatestClock(
		current === undefined ? state : decodeChange(sim.world, space, current),
	)
	floors.set(blind, floor)
	return floor
}

/** The greatest field clock of a record. */
export function greatestClock(state: RecordState): string {
	let greatest = ""
	for (const field of Object.values(state.fields)) if (field[1] > greatest) greatest = field[1]
	return greatest
}

/** For each blind id replaced after `toMs`, the row that stood at it: greatest `received_at` at or before it, then `seq`. */
function pickedRows(store: SpaceStore, toMs: number): ReadonlyMap<string, StoredChange> {
	const picked = new Map<string, StoredChange>()
	for (const row of allHistory(store, toMs)) {
		if (row.received_at > toMs) continue
		const known = picked.get(row.blind_id)
		if (
			known === undefined ||
			row.received_at > known.received_at ||
			(row.received_at === known.received_at && row.seq > known.seq)
		) {
			picked.set(row.blind_id, row)
		}
	}
	return picked
}

function allCurrent(store: SpaceStore): StoredChange[] {
	const rows: StoredChange[] = []
	let cursor = 0
	for (;;) {
		const page = store.changesAfter(cursor, PAGE)
		rows.push(...page)
		if (page.length < PAGE) return rows
		cursor = page.at(-1)?.seq ?? cursor
	}
}

function allHistory(store: SpaceStore, toMs: number): HistoryChange[] {
	const rows: HistoryChange[] = []
	let cursor = 0
	for (;;) {
		const page = store.history(toMs, cursor, PAGE)
		rows.push(...page)
		if (page.length < PAGE) return rows
		cursor = page.at(-1)?.history_id ?? cursor
	}
}
