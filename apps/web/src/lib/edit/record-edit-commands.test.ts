import { describe, expect, test } from "bun:test"
import { editSchema, singleWriteEditSchema, writeCommand } from "./edit"
import { followPlan } from "./follow"

/** A single-write Edit, as `writeCommand` takes one. */
type SingleWrite = Parameters<typeof writeCommand>[0]

describe("record-values", () => {
	const edit: SingleWrite = {
		kind: "record-values",
		against: "gains-id",
		values: [{ account: "bank-id", date: "2026-10-31", value: "1,000.5" }],
	}

	test("is account value --file -, with the batch as typed on stdin, and --dry-run first", () => {
		const stdin = JSON.stringify({ against: "gains-id", values: edit.values })
		expect(writeCommand(edit, false)).toEqual({
			argv: ["account", "value", "--file", "-", "--json"],
			stdin,
		})
		expect(writeCommand(edit, true)).toEqual({
			argv: ["account", "value", "--file", "-", "--dry-run", "--json"],
			stdin,
		})
	})

	test("changes no plan the Snapshot projects", () => {
		expect(followPlan(["base"], edit)).toEqual(["base"])
		expect(followPlan([], edit)).toEqual([])
	})

	test("a preview is the same dry-run argv and stdin, so it runs the write rolled back and nothing else", () => {
		const preview = singleWriteEditSchema.parse({ ...edit, preview: true })
		expect(preview).toMatchObject({ preview: true })
		const dry = writeCommand(edit, true)
		expect(writeCommand(preview, true)).toEqual(dry)
		expect(dry.argv).toContain("--dry-run")
		expect(JSON.parse(dry.stdin ?? "null")).toEqual({ against: "gains-id", values: edit.values })
	})

	test("preview is true or absent: false is refused", () => {
		expect(editSchema.safeParse({ ...edit, preview: false }).success).toBe(false)
		expect(editSchema.safeParse({ ...edit, preview: "yes" }).success).toBe(false)
	})
})

describe("record-actuals", () => {
	const ID = "11111111-1111-4111-8111-111111111111"
	const OTHER = "22222222-2222-4222-8222-222222222222"
	const edit: SingleWrite = {
		kind: "record-actuals",
		against: ID,
		date: "2026-10-31",
		entries: [{ account: OTHER, side: "income", amount: "1000.00" }],
	}
	const dry = ["tx", "import", "-", "--dry-run", "--json"]
	const real = ["tx", "import", "-", "--json"]

	test("is tx import -, with --dry-run first and no user text in the argv", () => {
		expect(writeCommand(edit, false).argv).toEqual(real)
		expect(writeCommand(edit, true).argv).toEqual(dry)
		for (const argv of [real, dry]) {
			const text = `${JSON.stringify(argv)}`
			for (const value of [ID, OTHER, "1000.00", "2026-10-31"]) expect(text).not.toContain(value)
		}
	})

	test("puts the whole CSV on stdin, with the external ref built from the Edit's month", () => {
		const command = writeCommand(edit, false)
		expect(command.stdin).toBe(
			`${["date,from,to,amount,memo,external_ref,project", `2026-10-31,${OTHER},${ID},1000.00,Recorded in Check in,dashboard:actuals:2026-10:${OTHER},`].join("\n")}\n`,
		)
		expect(writeCommand(edit, true).stdin).toBe(command.stdin)
	})

	test("a preview is the same dry-run argv and stdin, so it writes nothing", () => {
		const preview = singleWriteEditSchema.parse({ ...edit, preview: true })
		expect(writeCommand(preview, true)).toEqual(writeCommand(edit, true))
	})

	test("changes no plan the Snapshot projects", () => {
		expect(followPlan(["base"], edit)).toEqual(["base"])
		expect(followPlan([], edit)).toEqual([])
	})
})
