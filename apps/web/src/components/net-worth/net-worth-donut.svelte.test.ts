import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { formatCompact } from "../../lib/format"
import { netWorthPageView } from "../../lib/view/net-worth/page"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import DonutLegend from "./DonutLegend.svelte"
import NetWorthDonut from "./NetWorthDonut.svelte"

function composition() {
	const found = netWorthPageView(DEMO, "base", "2026-10").composition
	if (found === null) throw new Error("today has a composition")
	return found
}

describe("the donut at the viewing month", () => {
	test("writes the compact net worth in the hole", () => {
		const view = composition()
		const { body } = render(NetWorthDonut, { props: { composition: view, size: 220 } })
		expect(body).toContain("data-net-worth-donut")
		expect(body).toContain('aria-hidden="true"')
		expect(body).toContain(`>${formatCompact(view.total ?? "")}</text>`)
		expect(body).toContain("net-worth-debt-hatch")
	})

	test("carries the exact figure of every part and of the total in the list's title", () => {
		const view = composition()
		const { body } = render(DonutLegend, { props: { composition: view } })
		expect(body).toContain("Today, 31 Oct 2026")
		for (const heading of ["You own", "You owe", "Net worth"]) expect(body).toContain(heading)
		for (const part of [...view.assets, ...view.debts])
			expect(body).toContain(`title="${part.amount}"`)
		expect(body).toContain(`title="${view.total}"`)
		expect(body).toContain("736k")
		expect(body).toContain("184k")
	})
})
