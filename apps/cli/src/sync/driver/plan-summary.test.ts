import { describe, expect, test } from "bun:test"
import { createChartOfAccounts } from "@trajectonomics/core/ledger"
import { validateShareRecord } from "@trajectonomics/sync-core"
import { must as homeMust, ledgerHome, mustOpen } from "../../store/testing"
import type { Ledger, Store } from "../../store/types"
import { readSpace, writeSpace } from "../store/tables"
import { must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { PLAN_SUMMARY, planSummaryOf, writePlanSummary } from "./plan-summary"
import { pushLeaf } from "./push"
import { fieldOf, shareValues } from "./record-values"
import type { Session } from "./session"
import { liveRecord } from "./shared"
import { createSpace } from "./space-create"
import { setSpaceSummaries } from "./space-summaries"
import { device } from "./triggers-shared.test-support"

const TODAY = "2026-01-02"

/** The ledger a builder fills through a scratch store, read back whole. */
function ledgerOf(build: (store: Store) => void): Ledger {
	const store = mustOpen(ledgerHome())
	build(store)
	const ledger = homeMust(store.ledger())
	store.close()
	return ledger
}

function account(store: Store, name: string, type: "asset" | "expense", currency: string): string {
	return homeMust(store.createAccount({ name, type, currency })).account.id
}

/** One transaction: `minor` debited to `debit` and credited from `credit`, in `currency`. */
function move(store: Store, debit: string, credit: string, minor: number, currency: string): void {
	homeMust(
		store.addTransaction({
			date: "2026-01-01",
			postings: [
				{ accountId: debit, amount: minor, currency },
				{ accountId: credit, amount: -minor, currency },
			],
		}),
	)
}

/** A ledger holding one THB transaction of `minor` from Cash to Food: its net worth is `-minor`. */
function thbLedger(minor: number): Ledger {
	return ledgerOf((store) => {
		move(
			store,
			account(store, "Food", "expense", "THB"),
			account(store, "Cash", "asset", "THB"),
			minor,
			"THB",
		)
	})
}

/** The THB ledger plus a USD asset the store would refuse: two currencies in its net worth. */
function twoCurrencyLedger(): Ledger {
	const base = thbLedger(100)
	const inputs = [...base.chart.values()].map((a) => ({
		id: a.id,
		type: a.type,
		currency: a.currency,
		entityId: a.entityId,
		...(a.parentId === undefined ? {} : { parentId: a.parentId }),
	}))
	const chart = createChartOfAccounts([
		...inputs,
		{ id: "wallet-usd", type: "asset", currency: "USD", entityId: inputs[0]!.entityId },
	])
	const first = base.accounts[0]
	if (first === undefined) throw new Error("the THB ledger held no account row")
	const wallet = { ...first, id: "wallet-usd", name: "Wallet", currency: "USD" }
	return { chart, transactions: base.transactions, accounts: [...base.accounts, wallet] }
}

/** Two maximal asset rows: every row is in range, only their sum leaves it. */
function overflowLedger(): Ledger {
	const max = Number.MAX_SAFE_INTEGER
	return ledgerOf((store) => {
		move(
			store,
			account(store, "Food", "expense", "THB"),
			account(store, "Cash", "asset", "THB"),
			max,
			"THB",
		)
		move(
			store,
			account(store, "Meals", "expense", "THB"),
			account(store, "Wallet", "asset", "THB"),
			max,
			"THB",
		)
	})
}

describe("the plan summary of a ledger", () => {
	test("one currency gives the three fields, and they validate", () => {
		const taken = planSummaryOf(thbLedger(12050), TODAY)
		expect(taken).toEqual({
			ok: true,
			values: { as_of: TODAY, currency: "THB", net_worth: "-120.50" },
		})
		if (!taken.ok) throw new Error("the summary was not taken")
		expect(validateShareRecord(PLAN_SUMMARY, "plan", taken.values)).toEqual({ ok: true })
	})

	test("an empty ledger, two currencies and an out-of-range total each give their reason", () => {
		expect(
			planSummaryOf(
				ledgerOf(() => {}),
				TODAY,
			),
		).toEqual({ ok: false, reason: "no-net-worth" })
		expect(planSummaryOf(twoCurrencyLedger(), TODAY)).toEqual({
			ok: false,
			reason: "several-currencies",
		})
		expect(planSummaryOf(overflowLedger(), TODAY)).toEqual({ ok: false, reason: "no-net-worth" })
	}, 60_000)
})

/** A summary space this account owns with the plan summary on, its ledger read through `read`. */
async function ownerSummary(read: () => Ledger) {
	const pack = relayPack()
	const session: Session = { ...(await device(pack.relay)), readLedger: read }
	const made = must(
		await createSpace(session, {
			kind: "summary",
			name: "Plan",
			myName: "Ann",
			summaries: [PLAN_SUMMARY],
		}),
	)
	pack.spaceId = made.spaceId
	return { session, pack, spaceId: made.spaceId }
}

describe("the plan-summary duty on a push", () => {
	test("a deleted space is skipped: no duty runs and nothing is written to it", async () => {
		let current = thbLedger(10000)
		const { session, spaceId } = await ownerSummary(() => current)
		current = thbLedger(20050)
		const row = readSpace(session.db, spaceId)
		if (row === null) throw new Error("the summary space has no sync state")
		writeSpace(session.db, { ...row, meta: { ...row.meta, deleted: true } })
		expect(await writePlanSummary(session, spaceId)).toBeUndefined()
		const held = liveRecord(session.db, spaceId, PLAN_SUMMARY, "plan")
		expect(shareValues(held)).toEqual({ as_of: TODAY, currency: "THB", net_worth: "-100.00" })
	}, 60_000)

	test("the record is written only when it changes", async () => {
		let current = thbLedger(10000)
		const { session, spaceId } = await ownerSummary(() => current)
		current = thbLedger(20050)
		const pushed = must(await pushLeaf(session))
		expect(pushed.duties.summaries).toEqual([{ spaceId, written: true, reason: null }])
		const again = must(await pushLeaf(session))
		expect(again.duties.summaries).toEqual([{ spaceId, written: false, reason: "unchanged" }])
	}, 60_000)

	test("switching off tombstones the record, and switching back on revives it without its deleted", async () => {
		const { session, spaceId } = await ownerSummary(() => thbLedger(12050))
		expect(liveRecord(session.db, spaceId, PLAN_SUMMARY, "plan")).toBeDefined()
		const off = must(await setSpaceSummaries(session, { spaceId, summaries: [], none: true }))
		expect(off).toEqual({ spaceId, summaries: [], deleted: 1 })
		expect(liveRecord(session.db, spaceId, PLAN_SUMMARY, "plan")).toBeUndefined()
		const on = must(
			await setSpaceSummaries(session, { spaceId, summaries: [PLAN_SUMMARY], none: false }),
		)
		expect(on).toEqual({ spaceId, summaries: [PLAN_SUMMARY], deleted: 0 })
		const revived = liveRecord(session.db, spaceId, PLAN_SUMMARY, "plan")
		if (revived === undefined) throw new Error("the revived plan summary is not live")
		expect(fieldOf(revived, "deleted")).toBe(false)
		const values = shareValues(revived)
		expect(values).toEqual({ as_of: TODAY, currency: "THB", net_worth: "-120.50" })
		if (values === undefined) throw new Error("the revived plan summary held no values")
		expect(validateShareRecord(PLAN_SUMMARY, "plan", values)).toEqual({ ok: true })
	}, 60_000)
})
