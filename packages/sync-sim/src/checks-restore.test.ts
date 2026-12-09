import { describe, expect, test } from "bun:test"
import { formatClock, type RecordState } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { expectedVersions } from "./checks-restore"
import { tickChecks } from "./checks-tick"
import { BASE_MS } from "./constants"
import { aSim, modelOf, signedChange } from "./fixture"
import { callRelay } from "./relay-calls"
import { startTick } from "./sim-tick"
import type { RestoreEntry, Sim } from "./sim-types"

const at = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })
const C1 = at(BASE_MS + 60_000)
const C2 = at(BASE_MS + 180_000)
const FRESH = at(BASE_MS + 600_000)

function push(sim: Sim, id: string, body: string, clock: string, baseSeq: number): void {
	const change = signedChange(
		sim,
		0,
		0,
		{ type: "note", id, fields: { body: [body, clock] } },
		{ baseSeq },
	)
	const reply = callRelay(sim, { method: "POST", op: "push", body: { changes: [change.wire] } })
	expect(reply.status).toBe(200)
}

/** Note `n-1` written at ticks 1 and 3, and `n-2` created at tick 3, all through the real relay. */
function twoVersions(): Sim {
	const sim = aSim(1)
	startTick(sim)
	push(sim, "n-1", "one", C1, 0)
	startTick(sim)
	startTick(sim)
	push(sim, "n-1", "two", C2, 1)
	push(sim, "n-2", "late", C2, 0)
	return sim
}

function entryOf(sim: Sim, toTick: number): RestoreEntry {
	return {
		device: 0,
		space: 0,
		toTick,
		atTick: sim.tick,
		expected: expectedVersions(sim, 0, toTick),
		matched: false,
	}
}

function report(sim: Sim, toTick: number, records: readonly RecordState[]): void {
	modelOf(sim, 0).restoredReports.push({ space: 0, toTick, records })
}

function note(id: string, body: string, clock: string, deleted?: boolean): RecordState {
	return {
		type: "note",
		id,
		fields: {
			body: [body, clock],
			...(deleted === undefined ? {} : { deleted: [deleted, clock] }),
		},
	}
}

const kindsOf = (sim: Sim): string[] => sim.failures.map((failure) => failure.kind)

describe("the expected versions at a tick, from the relay's store", () => {
	test("the version replaced after the tick, with the current row's greatest clock as its floor", () => {
		const sim = twoVersions()
		const atOne = expectedVersions(sim, 0, 1)
		expect(atOne.map((expected) => expected.state.id)).toEqual(["n-1"])
		expect(atOne[0]?.state.fields["body"]).toEqual(["one", C1])
		expect(atOne[0]?.floor).toBe(C2)
	})

	test("a record unchanged since the tick, or created after it, is left out", () => {
		const sim = twoVersions()
		expect(expectedVersions(sim, 0, 3)).toEqual([])
	})
})

describe("the restore check", () => {
	test("a report with a wrong value is restore-wrong", () => {
		const sim = twoVersions()
		sim.restores.push(entryOf(sim, 1))
		report(sim, 1, [note("n-1", "WRONG", FRESH, false)])
		tickChecks(sim)
		expect(kindsOf(sim)).toContain("restore-wrong")
	})

	test("a report whose clock is not above the floor is restore-wrong", () => {
		const sim = twoVersions()
		sim.restores.push(entryOf(sim, 1))
		report(sim, 1, [note("n-1", "one", C2, false)])
		tickChecks(sim)
		expect(kindsOf(sim)).toContain("restore-wrong")
	})

	test("a report holding the expected version at fresh clocks matches and joins the oracle", () => {
		const sim = twoVersions()
		const entry = entryOf(sim, 1)
		sim.restores.push(entry)
		report(sim, 1, [note("n-1", "one", FRESH, false)])
		tickChecks(sim)
		expect(kindsOf(sim)).not.toContain("restore-wrong")
		expect(entry.matched).toBe(true)
		expect(sim.restoresMatched).toBe(1)
		expect(
			sim.acked.some(
				(ackedRow) =>
					ackedRow.space === 0 &&
					ackedRow.state.id === "n-1" &&
					ackedRow.state.fields["body"]?.[0] === "one" &&
					ackedRow.state.fields["deleted"]?.[0] === false,
			),
		).toBe(true)
	})

	test("two restores of one device to the same tick each match their own report", () => {
		const sim = twoVersions()
		const first = entryOf(sim, 1)
		const second = entryOf(sim, 1)
		sim.restores.push(first, second)
		report(sim, 1, [note("n-1", "one", FRESH, false)])
		tickChecks(sim)
		report(sim, 1, [note("n-1", "one", FRESH, false)])
		tickChecks(sim)
		expect([first.matched, second.matched]).toEqual([true, true])
		finalChecks(sim)
		expect(kindsOf(sim)).not.toContain("restore-missed")
	})

	test("a report re-stamping a record not replaced since the tick is restore-wrong", () => {
		const sim = twoVersions()
		sim.restores.push(entryOf(sim, 1))
		report(sim, 1, [note("n-1", "one", FRESH, false), note("n-2", "new", FRESH, false)])
		tickChecks(sim)
		expect(kindsOf(sim)).toContain("restore-wrong")
	})

	test("a second report for a matched entry is restore-wrong, and counts once", () => {
		const sim = twoVersions()
		sim.restores.push(entryOf(sim, 1))
		report(sim, 1, [note("n-1", "one", FRESH, false)])
		tickChecks(sim)
		report(sim, 1, [note("n-1", "one", FRESH, false)])
		tickChecks(sim)
		expect(sim.restoresMatched).toBe(1)
		expect(kindsOf(sim)).toContain("restore-wrong")
	})

	test("an entry no report matched is restore-missed once settled", () => {
		const sim = twoVersions()
		sim.restores.push(entryOf(sim, 1))
		finalChecks(sim)
		expect(kindsOf(sim)).toContain("restore-missed")
	})
})
