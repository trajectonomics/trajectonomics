import { describe, expect, test } from "bun:test"
import {
	accountOf,
	add,
	buildLog,
	genesis,
	leave,
	remove,
	rotate,
	type Step,
	setRole,
} from "../scripts/vectors/log-builder"
import { type LogEntry, type LogState, replayLog, resignTargets } from "./index"

const SPACE = buildLog([genesis("ana")])[0]?.space_id ?? ""

/** The state before a log's last entry, and that entry. */
function before(steps: readonly Step[]): { state: LogState; entry: LogEntry } {
	const entries = buildLog(steps)
	const prior = replayLog(entries.slice(0, -1), { spaceId: SPACE })
	const entry = entries.at(-1)
	if (!prior.ok || entry === undefined) throw new Error("the log before its last entry replays")
	return { state: prior.state, entry }
}

const TEAM = [
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cy", "reader", "all", 1),
]

describe("resignTargets: whom a writer re-signs after its entry (ADR 0004, decision 3)", () => {
	test("a remove re-signs the member it takes away", () => {
		const { state, entry } = before([...TEAM, remove("ana", "bo", 2)])
		expect(resignTargets(state, entry)).toEqual([accountOf("bo")])
	})

	test("a set-role that takes writing away re-signs its member", () => {
		const { state, entry } = before([...TEAM, setRole("ana", "bo", "reader", 2)])
		expect(resignTargets(state, entry)).toEqual([accountOf("bo")])
	})

	test("a set-role that keeps writing re-signs nobody", () => {
		const { state, entry } = before([...TEAM, setRole("ana", "bo", "admin", 2)])
		expect(resignTargets(state, entry)).toEqual([])
	})

	test("a rotate re-signs each leaver its new epoch leaves out", () => {
		const { state, entry } = before([...TEAM, leave("cy", 1), rotate("ana", 2)])
		expect(resignTargets(state, entry)).toEqual([accountOf("cy")])
	})

	test("a remove after a leave also re-signs the leaver, whose rotate it replaces", () => {
		const { state, entry } = before([...TEAM, leave("cy", 1), remove("ana", "bo", 2)])
		expect(resignTargets(state, entry)).toEqual([accountOf("bo"), accountOf("cy")].sort())
	})

	test("an add from now after a leave re-signs the leaver, since its new epoch clears them", () => {
		const { state, entry } = before([
			...TEAM,
			leave("cy", 1),
			add("ana", "ed", "writer", "from-now", 2),
		])
		expect(resignTargets(state, entry)).toEqual([accountOf("cy")])
	})

	test("an add re-signs nobody", () => {
		const { state, entry } = before([...TEAM, add("ana", "ed", "writer", "all", 2)])
		expect(resignTargets(state, entry)).toEqual([])
	})
})
