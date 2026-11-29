import { afterEach, describe, expect, test } from "bun:test"
import type { Pnl, Read } from "../lib/contract"
import type { PnlMonthReply } from "../lib/snapshot/pnl-month"
import { LOADING } from "../lib/view/state"
import { snapshotLoader } from "./browser"
import { PnlMonths, pnlMonths } from "./pnl-months.svelte"

const DATA: Pnl = {
	since: "2025-06-01",
	until: "2025-06-30",
	project: null,
	rows: [],
	totals: [],
}
const READ: Read<Pnl> = { argv: ["report", "pnl"], ok: true, data: DATA }

/** A transport that answers each ask in order, keeping the months it was sent. */
function transport(...replies: PnlMonthReply[]) {
	const asked: string[] = []
	return {
		asked: () => asked,
		ask: async (request: { month: string }) => {
			asked.push(request.month)
			return replies.shift() ?? { kind: "read", read: READ }
		},
	}
}

afterEach(() => snapshotLoader.replace(LOADING))

describe("the tab's P&L month reads", () => {
	test("a cache hit sends one request for one month", async () => {
		const t = transport({ kind: "read", read: READ })
		const reads = new PnlMonths(t.ask, async () => {})
		await reads.load("2025-06", "token", "")
		await reads.load("2025-06", "token", "")
		expect(t.asked()).toEqual(["2025-06"])
		expect(reads.loaded("2025-06")).toEqual(READ)
	})

	test("a month passed before its turn is never sent; only the wanted one is", async () => {
		const t = transport({ kind: "read", read: READ })
		const reads = new PnlMonths(t.ask, async () => {})
		await Promise.all([reads.load("2025-06", "token", ""), reads.load("2025-07", "token", "")])
		expect(t.asked()).toEqual(["2025-07"])
		expect(reads.loaded("2025-06")).toBeNull()
		expect(reads.loaded("2025-07")).toEqual(READ)
	})

	test("a Snapshot publish clears the month's read", async () => {
		const t = transport({ kind: "read", read: READ })
		const reads = new PnlMonths(t.ask, async () => {})
		await reads.load("2025-06", "token", "")
		expect(reads.loaded("2025-06")).toEqual(READ)
		reads.clear()
		expect(reads.loaded("2025-06")).toBeNull()
		await reads.load("2025-06", "token", "")
		expect(t.asked()).toEqual(["2025-06", "2025-06"])
	})

	test("a reply that began before a clear is dropped", async () => {
		let release: (reply: PnlMonthReply) => void = () => {}
		const gate = new Promise<PnlMonthReply>((resolve) => {
			release = resolve
		})
		const reads = new PnlMonths(
			async () => gate,
			async () => {},
		)
		const pending = reads.load("2025-06", "token", "")
		await Promise.resolve()
		reads.clear()
		release({ kind: "read", read: READ })
		await pending
		expect(reads.loaded("2025-06")).toBeNull()
	})

	test("the shared instance forgets every read on a publish", async () => {
		await pnlMonths.load("2025-06", null, "")
		expect(pnlMonths.entry("2025-06")).toEqual({ status: "waiting" })
		snapshotLoader.replace(LOADING)
		expect(pnlMonths.entry("2025-06")).toBeUndefined()
	})

	test("a failed read may be retried", async () => {
		const t = transport(
			{ kind: "failed", message: "No.", retry: true },
			{ kind: "read", read: READ },
		)
		const reads = new PnlMonths(t.ask, async () => {})
		await reads.load("2025-06", "token", "")
		expect(reads.loaded("2025-06")).toMatchObject({ ok: false, error: { message: "No." } })
		await reads.retry("2025-06", "token", "")
		expect(reads.loaded("2025-06")).toEqual(READ)
		expect(t.asked()).toEqual(["2025-06", "2025-06"])
	})
})
