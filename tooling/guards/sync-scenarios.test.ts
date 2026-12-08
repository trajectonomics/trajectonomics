import { describe, expect, it } from "bun:test"
import { join } from "node:path"
import { coverageProblems, repositoryProblems, threatIds } from "./sync-scenarios"

const ROOT = join(import.meta.dir, "..", "..")
const IDS = ["T1", "T2", "T3"]

describe("sync scenarios", () => {
	it("reads the threat ids of ADR 0007's attacker table in table order, indented or not", () => {
		const adr = [
			"   | Sees | Never sees |",
			"   | Account ids | Names |",
			"   | T1 | **Curious relay** | guess |",
			"| T2 | **Withheld** | withhold |",
			"   | T18 | **Sign-in** | token |",
		].join("\n")
		expect(threatIds(adr)).toEqual(["T1", "T2", "T18"])
	})

	it("reads a threat id written with no spaces, or in bold inside its cell", () => {
		const adr = ["|T19| **Row** | x |", "| **T20** | **Row** | x |"].join("\n")
		expect(threatIds(adr)).toEqual(["T19", "T20"])
	})

	it("passes when every threat has a scenario, or a reason, and nothing else", () => {
		expect(
			coverageProblems(
				IDS,
				[
					{ file: "scenarios/a.json", threat: "T1" },
					{ file: "scenarios/b.json", threat: "T2" },
				],
				[{ threat: "T3", reason: "A property of the phone." }],
			),
		).toEqual([])
	})

	it("reports a scenario that names a threat ADR 0007 does not list", () => {
		expect(
			coverageProblems(
				IDS,
				[{ file: "scenarios/x.json", threat: "T9" }],
				[{ threat: "T1", reason: "r" }],
			),
		).toContain("scenarios/x.json names T9, which ADR 0007 does not list")
	})

	it("reports an untested line that names a threat ADR 0007 does not list", () => {
		expect(coverageProblems(IDS, [], [{ threat: "T42", reason: "r" }])).toContain(
			"untested.json names T42, which ADR 0007 does not list",
		)
	})

	it("reports an untested line with no reason", () => {
		expect(coverageProblems(IDS, [], [{ threat: "T1", reason: "  " }])).toContain(
			"untested.json gives T1 no reason",
		)
	})

	it("reports a threat that is both covered and untested", () => {
		expect(
			coverageProblems(
				IDS,
				[{ file: "scenarios/a.json", threat: "T1" }],
				[{ threat: "T1", reason: "r" }],
			),
		).toContain("T1 has a scenario and an untested line; keep one")
	})

	it("reports each threat with neither a scenario nor a reason", () => {
		expect(coverageProblems(IDS, [], [{ threat: "T1", reason: "r" }])).toEqual([
			"T2 has no scenario in packages/sync-core/vectors/scenarios/ and no line in untested.json",
			"T3 has no scenario in packages/sync-core/vectors/scenarios/ and no line in untested.json",
		])
	})

	it("reports an ADR with no attacker rows", () => {
		expect(coverageProblems([], [], [])).toEqual(["ADR 0007 has no attacker rows"])
	})

	it("finds no problem in the repository: every ADR 0007 threat has a scenario or a reason", () => {
		expect(repositoryProblems(ROOT)).toEqual([])
	})
})
