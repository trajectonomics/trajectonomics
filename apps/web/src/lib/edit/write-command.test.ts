import { describe, expect, test } from "bun:test"
import { editSchema, singleWriteEditSchema, writeCommand } from "./edit"

/** A single-write Edit, as `writeCommand` takes one. */
type SingleWrite = Parameters<typeof writeCommand>[0]

const HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`

describe("writeCommand", () => {
	test("create-ledger is init --json, with no dry run and no input", () => {
		const edit = singleWriteEditSchema.parse(editSchema.parse({ kind: "create-ledger" }))
		expect(edit).toEqual({ kind: "create-ledger" })
		expect(writeCommand(edit, false)).toEqual({ argv: ["init", "--json"] })
		expect(writeCommand(edit, true)).toEqual({ argv: ["init", "--json"] })
		expect(editSchema.safeParse({ kind: "create-ledger", name: "x" }).success).toBe(false)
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
