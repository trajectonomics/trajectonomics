import { describe, expect, test } from "bun:test"
import { writeCommand } from "./edit"
import { followPlan } from "./follow"

type SingleWrite = Parameters<typeof writeCommand>[0]

const HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`

describe("the household Edits", () => {
	const household = { schemaVersion: 1, people: [], anchors: [] }

	test("set-household is scenario household --file -, with the document on stdin, and --dry-run first", () => {
		const edit: SingleWrite = {
			kind: "set-household",
			name: "early",
			householdHash: HASH,
			household,
		}
		expect(writeCommand(edit, false)).toEqual({
			argv: ["scenario", "household", "early", "--file", "-", "--if-hash", HASH, "--json"],
			stdin: JSON.stringify(household),
		})
		expect(writeCommand(edit, true)).toEqual({
			argv: [
				"scenario",
				"household",
				"early",
				"--file",
				"-",
				"--if-hash",
				HASH,
				"--dry-run",
				"--json",
			],
			stdin: JSON.stringify(household),
		})
	})

	test("remove-household is scenario household --none, with and without --dry-run", () => {
		const edit: SingleWrite = { kind: "remove-household", name: "early", householdHash: HASH }
		expect(writeCommand(edit, false)).toEqual({
			argv: ["scenario", "household", "early", "--none", "--if-hash", HASH, "--json"],
		})
		expect(writeCommand(edit, true)).toEqual({
			argv: ["scenario", "household", "early", "--none", "--if-hash", HASH, "--dry-run", "--json"],
		})
	})

	test("neither changes the list of plans the Snapshot projects", () => {
		expect(
			followPlan(["base", "early"], {
				kind: "remove-household",
				name: "early",
				householdHash: HASH,
			}),
		).toEqual(["base", "early"])
		expect(
			followPlan([], { kind: "set-household", name: "early", householdHash: HASH, household }),
		).toEqual([])
	})
})
