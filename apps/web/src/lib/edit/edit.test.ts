import { describe, expect, test } from "bun:test"
import { EDIT_KINDS, editSchema, singleWriteEditSchema, writeCommand } from "./edit"
import { followPlan } from "./follow"

/** A single-write Edit, as `writeCommand` takes one. */
type SingleWrite = Parameters<typeof writeCommand>[0]

/** Whether the body schema refuses one Edit. */
function refused(body: unknown): void {
	expect(editSchema.safeParse(body).success).toBe(false)
}

const HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`

describe("the Edit list", () => {
	test("is exactly the kinds the Dashboard may send, and no read", () => {
		expect([...EDIT_KINDS]).toEqual([
			"create-ledger",
			"copy-plan",
			"apply-plan",
			"delete-plan",
			"set-household",
			"remove-household",
			"apply-overrides",
			"merge-tax",
			"set-tax",
			"remove-tax",
			"rename-plan",
			"set-plan-notes",
			"set-main-plan",
			"record-values",
			"record-actuals",
			"start-guided-plan",
		])
	})

	test("each Edit is one scenario write, and the schema refuses any other kind", () => {
		for (const kind of ["tx add", "account add", "init", "projection run", "delete-plan-now"])
			refused({ kind, name: "x" })
		for (const edit of [
			{ kind: "copy-plan", from: "base", name: "early", sets: [], removals: [], additions: [] },
			{ kind: "apply-plan", name: "early", contentHash: HASH, document: {} },
			{ kind: "delete-plan", name: "early" },
			{ kind: "set-household", name: "early", householdHash: HASH, household: {} },
			{ kind: "remove-household", name: "early", householdHash: HASH },
			{ kind: "merge-tax", name: "early", contentHash: HASH, flags: { children: "2" } },
			{ kind: "set-tax", name: "early", contentHash: HASH, flags: { filingStatus: "single" } },
			{ kind: "remove-tax", name: "early", contentHash: HASH },
		]) {
			expect(editSchema.safeParse(edit).success).toBe(true)
			expect(writeCommand(singleWriteEditSchema.parse(edit), false).argv[0]).toBe("scenario")
		}
	})

	test("the schema is strict: an extra field or a missing name is refused", () => {
		refused({ kind: "delete-plan", name: "x", force: true })
		refused({ kind: "copy-plan", from: "base" })
		refused({ kind: "delete-plan", name: "" })
	})

	test("the schema refuses a flag-shaped name in every field, so traj never reads one as a flag", () => {
		for (const edit of [
			{ kind: "copy-plan", from: "base", name: "--help" },
			{ kind: "copy-plan", from: "--help", name: "early" },
			{ kind: "apply-plan", name: "-h", contentHash: HASH, document: {} },
			{ kind: "delete-plan", name: "--dry-run" },
			{ kind: "set-household", name: "--file", householdHash: HASH, household: {} },
			{ kind: "remove-household", name: "--none", householdHash: HASH },
			{ kind: "delete-plan", name: "a\nb" },
			{ kind: "merge-tax", name: "--none", contentHash: HASH, flags: { children: "2" } },
			{ kind: "set-tax", name: "-h", contentHash: HASH, flags: { filingStatus: "single" } },
			{ kind: "remove-tax", name: "--merge", contentHash: HASH },
		])
			refused(edit)
	})

	test("a plan-changing Edit names the hash the page read; a missing or flag-shaped one is refused", () => {
		refused({ kind: "remove-household", name: "early" })
		for (const householdHash of ["--dry-run", "jcs1:sha256:short"])
			refused({ kind: "remove-household", name: "early", householdHash })
	})
})

describe("writeCommand", () => {
	test("create-ledger is init --json, with no dry run and no input", () => {
		const edit = singleWriteEditSchema.parse(editSchema.parse({ kind: "create-ledger" }))
		expect(edit).toEqual({ kind: "create-ledger" })
		expect(writeCommand(edit, false)).toEqual({ argv: ["init", "--json"] })
		expect(writeCommand(edit, true)).toEqual({ argv: ["init", "--json"] })
		refused({ kind: "create-ledger", name: "x" })
	})

	test("copy-plan is scenario fork, with and without --dry-run", () => {
		const edit: SingleWrite = {
			kind: "copy-plan",
			from: "base",
			name: "early",
			sets: [],
			removals: [],
			additions: [],
		}
		expect(writeCommand(edit, false)).toEqual({
			argv: ["scenario", "fork", "base", "early", "--json"],
		})
		expect(writeCommand(edit, true)).toEqual({
			argv: ["scenario", "fork", "base", "early", "--dry-run", "--json"],
		})
	})

	test("delete-plan is scenario rm, with and without --dry-run", () => {
		const edit: SingleWrite = { kind: "delete-plan", name: "early" }
		expect(writeCommand(edit, false)).toEqual({ argv: ["scenario", "rm", "early", "--json"] })
		expect(writeCommand(edit, true)).toEqual({
			argv: ["scenario", "rm", "early", "--dry-run", "--json"],
		})
	})

	test("apply-plan is scenario apply --file - --decimal, and the document goes on stdin", () => {
		const document = { schemaVersion: 4, currency: "THB" }
		const edit: SingleWrite = { kind: "apply-plan", name: "early", contentHash: HASH, document }
		expect(writeCommand(edit, false)).toEqual({
			argv: ["scenario", "apply", "early", "--file", "-", "--decimal", "--if-hash", HASH, "--json"],
			stdin: JSON.stringify(document),
		})
		expect(writeCommand(edit, true).argv).toEqual([
			"scenario",
			"apply",
			"early",
			"--file",
			"-",
			"--decimal",
			"--if-hash",
			HASH,
			"--dry-run",
			"--json",
		])
	})
})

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
