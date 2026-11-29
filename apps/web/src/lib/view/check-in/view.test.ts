import { describe, expect, test } from "bun:test"
import { demoSnapshotText } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { formatMoney } from "../../format"
import { checkInView } from "./view"

const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))

function withoutAccounts(): Snapshot {
	const next = structuredClone(DEMO)
	if (!next.reads.accounts.ok) throw new Error("the Demo reads its accounts")
	next.reads.accounts = { ...next.reads.accounts, data: { accounts: [] } }
	return next
}

function withFailedNetWorth(): Snapshot {
	const next = structuredClone(DEMO)
	next.reads.netWorth = {
		argv: ["report", "networth"],
		ok: false,
		error: { code: "read_failed", exitCode: 1, message: "No ledger" },
	}
	return next
}

describe("the Check in view of the Demo snapshot", () => {
	test("names the As-of as the day the figures were read, in the app's own date words", () => {
		const view = checkInView(DEMO, "", false)
		expect(view.greeting).toBe("Where you stand as of 31 Oct 2026")
	})

	test("takes the Net worth focus at the As-of month, with its line and exact figure", () => {
		const view = checkInView(DEMO, "", false)
		expect(view.focus).not.toBeNull()
		expect(view.focus?.total).toBe(
			DEMO.reads.netWorth.ok ? DEMO.reads.netWorth.data.totals?.[0]?.amount : null,
		)
		expect(view.focus?.currency).toBe("THB")
		expect(view.focus?.when).toBe("As of 31 Oct 2026")
		expect(view.focus?.points.length).toBeGreaterThan(0)
		expect(view.failure).toBeNull()
		expect(view.notice).toBeNull()
	})

	test("masks the focus's answer when amounts are hidden", () => {
		expect(checkInView(DEMO, "", true).focus?.label).toContain("hidden")
	})

	test("opens on the main plan and links its three chips to the plan's pages", () => {
		const view = checkInView(DEMO, "", false)
		expect(view.plan).toBe(DEMO.params.scenarios[0] ?? null)
		expect(view.chips).toEqual([
			{ label: "Income", path: "/income/" },
			{ label: "Expenses", path: "/expenses/" },
			{ label: "Household", path: "/household/" },
		])
	})

	test("holds no chips when the Snapshot holds no plan", () => {
		const view = checkInView({ ...DEMO, params: { ...DEMO.params, scenarios: [] } }, "", false)
		expect(view.plan).toBeNull()
		expect(view.chips).toEqual([])
	})

	test("lists the open assets and debts grouped as the value sheet groups them", () => {
		const view = checkInView(DEMO, "", false)
		expect(view.accountsFailure).toBeNull()
		expect(view.sheet?.groups.map((group) => group.title)).toEqual(["Assets", "Debts"])
		const rows = view.sheet?.groups.flatMap((group) => group.rows) ?? []
		expect(rows.map((row) => row.name)).toEqual(["Bank", "Fund", "Car Loan"])
		expect(rows.every((row) => row.balance !== null && row.lastDate !== null)).toBe(true)
		expect(rows.map((row) => formatMoney(row.balance ?? "0"))).toContain("662,300.00")
	})

	test("has no accounts when the sheet is empty", () => {
		const view = checkInView(withoutAccounts(), "", false)
		expect(view.sheet).not.toBeNull()
		expect(view.accountsFailure).toBeNull()
	})

	test("keeps a failed chart of accounts, so the page does not ask for accounts a person has", () => {
		const empty = withoutAccounts()
		empty.reads.accounts = {
			argv: ["account", "list"],
			ok: false,
			error: { code: "read_failed", exitCode: 1, message: "No ledger" },
		}
		const view = checkInView(empty, "", false)
		expect(view.sheet).toBeNull()
		expect(view.accountsFailure?.ok).toBe(false)
	})

	test("keeps the failed Read for the page's notice", () => {
		const view = checkInView(withFailedNetWorth(), "", false)
		expect(view.focus).toBeNull()
		expect(view.failure?.ok).toBe(false)
	})

	test("passes the As-of profit and loss Read straight through", () => {
		const view = checkInView(DEMO, "", false)
		expect(view.pnl.argv).toEqual(DEMO.reads.pnl.argv)
		expect(view.pnl.ok).toBe(DEMO.reads.pnl.ok)
	})
})
