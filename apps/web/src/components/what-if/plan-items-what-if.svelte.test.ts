import { afterAll, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { HASH, useSessionHooks } from "../../client/what-if.test-support"
import type { Snapshot } from "../../lib/contract"
import {
	baselineRead,
	documentRead,
	planDocument,
} from "../../lib/view/plan-items/fixtures.test-support"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import PlanItemsList from "../plan-items/PlanItemsList.svelte"

useSessionHooks()

// The Snapshot store is shared by every test file in the process, so it is put back as it was.
afterAll(() => snapshotLoader.replace(LOADING))

function list(kind: "income" | "expense" | "assets", name = "base"): string {
	return render(PlanItemsList, {
		props: {
			kind,
			name,
			doc: planDocument(),
			household: null,
			baseline: baselineRead(),
			editable: true,
			contentHash: HASH,
		},
	}).body
}

/** The Plan's compact tab of the same page: one small card per item, which opens the full card in the drawer. */
function compact(kind: "income" | "expense" | "assets"): string {
	return render(PlanItemsList, {
		props: {
			kind,
			name: "base",
			doc: planDocument(),
			household: null,
			baseline: baselineRead(),
			editable: true,
			contentHash: HASH,
			density: "compact",
		},
	}).body
}

describe("the planner pages while a What-if session is open", () => {
	test("with no session a card shows the plan as stored, with nothing struck through", () => {
		const body = list("expense")
		expect(body).not.toContain("<s ")
		expect(body).not.toContain("Off in this what-if")
	})

	test("an overridden amount shows the session's value, with the baseline's struck through and named", () => {
		whatIfSession.tryFlow("base", HASH, {
			stored: { id: "rent", amount: "14000.00" },
			edited: { id: "rent", amount: "9000.00" },
		})
		const body = list("expense")
		expect(body).toContain("9,000.00")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*14,000\.00/s)
	})

	test("a changed growth shows the baseline's text struck through beside the session's", () => {
		whatIfSession.tryFlow("base", HASH, {
			stored: { id: "rent", growth: { bps: 300 } },
			edited: { id: "rent", growth: { bps: 500 } },
		})
		const body = list("expense")
		expect(body).toContain("5.00% a year")
		expect(body).toMatch(/<s [^>]*>.*3\.00% a year/s)
	})

	test("a switched-off item is dimmed and says once that it is off in this what-if", () => {
		whatIfSession.setOff("base", HASH, "flows.rent", true)
		const body = list("expense")
		expect(body).toContain("opacity-60")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
	})

	test("an Account's changed rate is struck through, and a switched-off Account is dimmed", () => {
		whatIfSession.tryAccount("base", HASH, {
			stored: { id: "bank", rate: 100 },
			edited: { id: "bank", rate: 250 },
		})
		whatIfSession.setOff("base", HASH, "accounts.loan", true)
		const body = list("assets")
		expect(body).toContain("2.50%")
		expect(body).toMatch(/<s [^>]*>.*1\.00%/s)
		expect(body).toContain("opacity-60")
	})

	test("a page on another plan shows no mark: the session belongs to its own plan", () => {
		whatIfSession.setOff("base", HASH, "flows.rent", true)
		const body = list("expense", "retire-early")
		expect(body).not.toContain("p-4 opacity-60")
		expect(body).not.toContain("Off in this what-if")
	})
})

describe("the Plan's compact cards while a What-if session is open", () => {
	test("with no session a compact card shows the plan as stored, with nothing marked", () => {
		const body = compact("expense")
		expect(body).not.toContain("<s ")
		expect(body).not.toContain("Off in this what-if")
		expect(body).not.toContain("Changed in this what-if")
	})

	test("a changed amount shows the what-if's compact amount, with the baseline struck through", () => {
		whatIfSession.tryFlow("base", HASH, {
			stored: { id: "rent", amount: "14000.00" },
			edited: { id: "rent", amount: "9000.00" },
		})
		const body = compact("expense")
		expect(body).toContain("9k")
		expect(body).toMatch(/<s [^>]*>.*Baseline:.*14k/s)
		expect(body).not.toContain("Changed in this what-if")
	})

	test("a changed field the face does not show says the item changed", () => {
		whatIfSession.tryFlow("base", HASH, {
			stored: { id: "rent", growth: { bps: 300 } },
			edited: { id: "rent", growth: { bps: 500 } },
		})
		const body = compact("expense")
		expect(body).toContain("Changed in this what-if")
		expect(body).not.toContain("<s ")
	})

	test("a switched-off Flow is dimmed and says once that it is off", () => {
		whatIfSession.setOff("base", HASH, "flows.rent", true)
		const body = compact("expense")
		expect(body).toContain("opacity-60")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
	})

	test("a changed Account says it changed, and a switched-off one is dimmed and says so", () => {
		whatIfSession.tryAccount("base", HASH, {
			stored: { id: "bank", rate: 100 },
			edited: { id: "bank", rate: 250 },
		})
		whatIfSession.setOff("base", HASH, "accounts.loan", true)
		const body = compact("assets")
		expect(body).toContain("Changed in this what-if")
		expect(body.split("Off in this what-if").length - 1).toBe(1)
		expect(body).toContain("opacity-60")
	})
})

describe("an Account card while a What-if changes its payout", () => {
	test("the payout in the session names the Milestone the plan labels", () => {
		const doc = planDocument()
		doc.milestones = [{ id: "retire", displayLabel: "Retirement" }]
		const bank = doc.accounts.find((account) => account.id === "bank")
		if (bank === undefined) throw new Error("the fixture has a bank")
		const payout = { bps: "4.00", frequency: "annual", rounding: "halfUp", startAt: "retire" }
		bank.payout = payout
		const snapshot: Snapshot = structuredClone(DEMO)
		snapshot.reads.documents["base"] = documentRead(doc)
		replaceSnapshot(snapshot)
		whatIfSession.tryAccount("base", HASH, {
			stored: { id: "bank", payout },
			edited: { id: "bank", payout: { ...payout, bps: "5.00" } },
		})
		const body = render(PlanItemsList, {
			props: {
				kind: "assets",
				name: "base",
				doc,
				household: null,
				baseline: baselineRead(),
				editable: true,
				contentHash: HASH,
			},
		}).body
		const html = body.replace(/<!--[\s\S]*?-->/g, "")
		expect(html).toContain(
			'Pays out 5% a year from <span class="wrap-anywhere" data-item="retire" data-kind="milestone">Retirement</span>',
		)
	})
})
