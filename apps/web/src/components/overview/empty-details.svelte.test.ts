import { afterEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import type { AllowancesSummary } from "../../lib/view/allowances/home"
import type { ChanceSummary } from "../../lib/view/chance/page"
import { type NetWorthView, netWorthView } from "../../lib/view/net-worth/view"
import { failedRead, netWorth, okRead, row } from "../../lib/view/overview/fixtures.test-support"
import type { ProjectionView } from "../../lib/view/overview/projection"
import type { ScenarioView } from "../../lib/view/overview/scenario"
import type { TaxView } from "../../lib/view/overview/tax"
import AccountsCard from "./AccountsCard.svelte"
import AllowancesCard from "./AllowancesCard.svelte"
import ChanceCard from "./ChanceCard.svelte"
import NetWorthCard from "./NetWorthCard.svelte"
import ProjectionCard from "./ProjectionCard.svelte"
import TaxCard from "./TaxCard.svelte"

const NW_ARGV = ["report", "networth", "--as-of", "2026-10-31", "--json"]

/** The card's Details disclosure, empty when the card draws none. */
function detailsOf(body: string): string {
	const start = body.indexOf("<details")
	const end = body.indexOf("</details>")
	return start < 0 || end < 0 ? "" : body.slice(start, end)
}

function failed<T>(argv: string[]): ScenarioView<T> {
	return { status: "ready", name: "base", read: failedRead<T>(argv) }
}

/** Every summary card that still renders when its Read fails. */
function failedCards(): { readonly command: string; readonly body: string }[] {
	const netWorthRead = failedRead<NetWorthView>(NW_ARGV)
	return [
		{
			command: "openretire report networth --as-of 2026-10-31 --json",
			body: render(NetWorthCard, { props: { netWorth: netWorthRead } }).body,
		},
		{
			command: "openretire report networth --as-of 2026-10-31 --json",
			body: render(AccountsCard, { props: { netWorth: netWorthRead } }).body,
		},
		{
			command: "openretire projection",
			body: render(ProjectionCard, {
				props: { scenario: failed<ProjectionView | null>(["projection"]) },
			}).body,
		},
		{
			command: "openretire projection chance",
			body: render(ChanceCard, {
				props: { scenario: failed<ChanceSummary>(["projection", "chance"]) },
			}).body,
		},
		{
			command: "openretire projection",
			body: render(TaxCard, {
				props: { scenario: failed<TaxView>(["projection"]) },
			}).body,
		},
		{
			command: "openretire projection allowances",
			body: render(AllowancesCard, {
				props: { scenario: failed<AllowancesSummary | null>(["projection", "allowances"]) },
			}).body,
		},
	]
}

describe("a failed Read draws no empty Details", () => {
	afterEach(() => {
		preferences.showCommands = false
	})

	test("with the commands off, no summary card shows a footer or a Details", () => {
		preferences.showCommands = false
		for (const card of failedCards()) {
			expect(card.body).toContain("could not be read")
			expect(card.body).not.toContain("<footer")
			expect(card.body).not.toContain("<details")
		}
	})

	test("with the commands on, each failed card still shows its command", () => {
		preferences.showCommands = true
		for (const card of failedCards()) {
			expect(card.body).toContain("could not be read")
			const details = detailsOf(card.body)
			expect(details).toContain("<details")
			expect(details).toContain(card.command)
		}
	})

	test("with the commands off and a figure to show, Details stays", () => {
		preferences.showCommands = false
		const totals = [{ currency: "THB", amount: "600.00" }]
		const rows = [row("Bank", "asset", "600.00")]
		const read = okRead(NW_ARGV, netWorthView(netWorth("2026-10-31", rows, totals)))
		const details = detailsOf(render(NetWorthCard, { props: { netWorth: read } }).body)
		expect(details).toContain("<details")
		expect(details).toContain("600.00")
		expect(details).not.toContain("openretire ")
	})
})
