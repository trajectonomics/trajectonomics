import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import CashFlowFocus from "./CashFlowFocus.svelte"

const READ = DEMO.reads.projections["base"]
if (READ === undefined || !READ.ok) throw new Error("the Demo has a projection for base")

describe("CashFlowFocus", () => {
	test("labels the first year with what is left over and where the money came from", () => {
		const { body } = render(CashFlowFocus, { props: { run: READ.data, month: "2026-10" } })
		expect(body).toContain(
			"Where does your money go in 2026? 295k THB left over. From 2.42M THB coming in.",
		)
		expect(body).toContain("Oct 2026 is in the year from 31 Oct 2026 to 30 Oct 2027.")
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("295k")
		expect(body).toContain("left over")
		expect(body).toContain("2.42M")
		expect(body).toContain("h-14")
		expect(body).not.toContain("data-primary-action")
	})

	test("follows the roll-up that holds the viewing month", () => {
		const { body } = render(CashFlowFocus, { props: { run: READ.data, month: "2027-10" } })
		expect(body).toContain("Where does your money go in 2027?")
		expect(body).toContain("Oct 2027 is in the year from 31 Oct 2027 to 30 Oct 2028.")
	})

	test("says a month before the plan starts is its first year", () => {
		const { body } = render(CashFlowFocus, { props: { run: READ.data, month: "2025-03" } })
		expect(body).toContain("Mar 2025 is before the plan starts, so this is its first year.")
	})

	test("masks the answer and the money in with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = render(CashFlowFocus, { props: { run: READ.data, month: "2026-10" } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(
			"Where does your money go in 2026? The amount is hidden, and it is left over. From an amount that is hidden coming in.",
		)
		expect(body).toContain("•••••")
		expect(body).not.toContain("295k")
		expect(body).not.toContain("2.42M")
	})
})
