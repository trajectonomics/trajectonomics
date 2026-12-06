import { describe, expect, test } from "bun:test"
import { EDIT_KINDS, editSchema, singleWriteEditSchema, writeCommand } from "./edit"
import { followPlan } from "./follow"

/** Whether the body schema refuses one Edit. */
function refused(body: unknown): void {
	expect(editSchema.safeParse(body).success).toBe(false)
}

const HASH = `jcs1:sha256:${"0123456789abcdef".repeat(4)}`
const ACCOUNT = "01a22d16-ac9e-70fa-9605-93382313e302"
const DATE = "2026-11-30"

/** One row of an add-accounts Edit, with its first value when it states one. */
function row(
	name: string,
	type: "asset" | "liability" | "equity" | "income" | "expense",
	value?: string,
) {
	return value === undefined
		? { name, type, currency: "THB" }
		: { name, type, currency: "THB", value }
}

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
			"save-setup",
			"add-accounts",
			"close-account",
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

	test("the schema refuses a flag-shaped name in every field, so openretire never reads one as a flag", () => {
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

describe("add-accounts", () => {
	test("values prepend Opening balances and carry against and date into one document", () => {
		const accounts = [row("Savings", "asset", "250000.00"), row("Card", "liability", "12000.00")]
		const edit = singleWriteEditSchema.parse({ kind: "add-accounts", date: DATE, accounts })
		expect(writeCommand(edit, false)).toEqual({
			argv: ["account", "add", "--file", "-", "--json"],
			stdin: JSON.stringify({
				date: DATE,
				against: "Opening balances",
				accounts: [row("Opening balances", "equity"), ...accounts],
			}),
		})
		expect(writeCommand(edit, true).argv).toEqual([
			"account",
			"add",
			"--file",
			"-",
			"--dry-run",
			"--json",
		])
	})

	test("no values writes only the rows, in order, with no date or against", () => {
		const accounts = [row("Salary", "income"), row("Food", "expense")]
		const edit = singleWriteEditSchema.parse({ kind: "add-accounts", accounts })
		expect(writeCommand(edit, false)).toEqual({
			argv: ["account", "add", "--file", "-", "--json"],
			stdin: JSON.stringify({ accounts }),
		})
	})

	test("a row named Opening balances with another type still gets the equity prepended", () => {
		const accounts = [row("Opening balances", "income"), row("Savings", "asset", "1.00")]
		const edit = singleWriteEditSchema.parse({ kind: "add-accounts", date: DATE, accounts })
		expect(JSON.parse(writeCommand(edit, false).stdin ?? "").accounts).toEqual([
			row("Opening balances", "equity"),
			...accounts,
		])
	})

	test("a row already named Opening balances is not prepended twice", () => {
		const accounts = [row("Opening balances", "equity"), row("Savings", "asset", "1.00")]
		const edit = singleWriteEditSchema.parse({ kind: "add-accounts", date: DATE, accounts })
		expect(JSON.parse(writeCommand(edit, false).stdin ?? "")).toEqual({
			date: DATE,
			against: "Opening balances",
			accounts,
		})
	})

	test("the body refuses what the page must fix before openretire runs", () => {
		const base = { kind: "add-accounts", date: DATE, accounts: [row("Savings", "asset", "1.00")] }
		refused({ ...base, surprise: true })
		refused({ ...base, accounts: [row("Savings", "asset", "1,000.00")] })
		refused({ kind: "add-accounts", accounts: base.accounts })
		refused({ kind: "add-accounts", date: DATE, accounts: [] })
		refused({ ...base, accounts: Array.from({ length: 51 }, (_, i) => row(`A${i}`, "asset")) })
		expect(
			editSchema.safeParse({
				...base,
				accounts: Array.from({ length: 50 }, (_, i) => row(`A${i}`, "asset")),
			}).success,
		).toBe(true)
	})
})

describe("close-account", () => {
	test("is account close <id>, dry then real, and takes an id rather than a name", () => {
		const edit = singleWriteEditSchema.parse({ kind: "close-account", account: ACCOUNT })
		expect(writeCommand(edit, false)).toEqual({ argv: ["account", "close", ACCOUNT, "--json"] })
		expect(writeCommand(edit, true)).toEqual({
			argv: ["account", "close", ACCOUNT, "--dry-run", "--json"],
		})
		refused({ kind: "close-account", account: "Savings" })
		refused({ kind: "close-account", account: ACCOUNT, force: true })
	})

	test("leaves the plan list unchanged", () => {
		expect(
			followPlan(["base"], editSchema.parse({ kind: "close-account", account: ACCOUNT })),
		).toEqual(["base"])
	})
})
