import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { useSessionHooks } from "../../client/what-if.test-support"
import { insideDetails, outsideDetails } from "../../lib/view/details.test-support"
import { assetCardsOf } from "../../lib/view/plan-items/asset-card"
import { homeDraft, planWithHome } from "../../lib/view/plan-items/asset-fixtures.test-support"
import { homeRun } from "../../lib/view/plan-items/asset-run.test-support"
import AssetCard from "./AssetCard.svelte"

useSessionHooks()

const HASH = "jcs1:sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const doc = planWithHome(homeDraft({ saleDate: "2028-07-15" }))

function page(): string {
	const [card] = assetCardsOf(doc, undefined, homeRun())
	if (card === undefined) throw new Error("the fixture has no home")
	return render(AssetCard, {
		props: {
			card,
			currency: "THB",
			editable: false,
			plan: "base",
			contentHash: HASH,
			onEdit: () => {},
			onTry: () => {},
		},
	}).body
}

describe("a home's card leads with its answer and folds its notes", () => {
	test("its notes sit behind one tap, under the chart", () => {
		const body = page()
		expect(body).toContain("How these are read")
		expect(insideDetails(body)).toContain("Home or car")
		expect(insideDetails(body)).toContain("Its loan is paid off on 15 Jul 2028.")
		expect(insideDetails(body)).toContain("not taxed in this plan")
		expect(outsideDetails(body)).not.toContain("Its loan is paid off")
	})

	test("the notes that need attention stay on the card", () => {
		expect(outsideDetails(page())).toContain("The engine reports money not funded")
	})

	test("an asset wears the asset edge, not a status tint, and the house icon", () => {
		const body = page()
		expect(body).toContain("border-l-chart-1")
		expect(body).not.toContain("bg-success-soft")
		expect(body).toContain("size-4 shrink-0 text-accent")
	})
})
