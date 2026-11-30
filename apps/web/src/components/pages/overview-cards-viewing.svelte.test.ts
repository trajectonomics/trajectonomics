import { afterAll, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { openDemoSession, useSessionHooks } from "../../client/what-if.test-support"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import OverviewPage from "./OverviewPage.svelte"

useSessionHooks()

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => {
	replaceSnapshot(DEMO)
	setTestUrl("http://127.0.0.1/?scenario=base")
})

/** The page as its route hands it a `?at=` month. */
function page(at: string): string {
	setTestUrl(`http://127.0.0.1/?scenario=base${at === "" ? "" : `&at=${at}`}`)
	return render(OverviewPage, { props: { scenario: "base", at } }).body
}

/** The titles of the summary cards that carry the "at {Mon YYYY}" tag. */
function taggedCards(body: string): (string | undefined)[] {
	return body
		.split(/(?=<section[^>]*data-card=)/)
		.slice(1)
		.filter((card) => card.includes("data-card-at"))
		.map((card) => /data-card="([^"]+)"/.exec(card)?.[1])
}

test.skipIf(ONE_PLAN_MVP)(
	"a past month tags exactly the four dated cards, and their links carry it",
	() => {
		const body = page("2025-06")
		expect(taggedCards(body)).toEqual([
			"Net worth",
			"Tax for 2026",
			"Accounts",
			"Spending in retirement",
		])
		expect(body.match(/at Jun 2025/g)?.length).toBe(4)
		for (const path of ["/net-worth/", "/assets-and-debts/", "/tax/", "/optimize/withdrawals/"]) {
			expect(body).toMatch(new RegExp(`href="${path}\\?at=2025-06[&"]`))
		}
		expect(body).toContain("462k")
		expect(body).not.toContain("1.21M")
	},
)

mvpOnly("a past month tags the three dated cards the MVP shows, and their links carry it", () => {
	const body = page("2025-06")
	expect(taggedCards(body)).toEqual(["Net worth", "Tax for 2026", "Accounts"])
	expect(body.match(/at Jun 2025/g)?.length).toBe(3)
	for (const path of ["/net-worth/", "/assets-and-debts/", "/tax/"]) {
		expect(body).toMatch(new RegExp(`href="${path}\\?at=2025-06[&"]`))
	}
	expect(body).toContain("462k")
	expect(body).not.toContain("1.21M")
})

test("the As-of month tags no card", () => {
	const body = page("")
	expect(taggedCards(body)).toEqual([])
	expect(body).toContain("1.21M")
})

test.skipIf(ONE_PLAN_MVP)("a future month shows the monthly row and the month's tax year", () => {
	const body = page("2030-06")
	expect(taggedCards(body)).toEqual([
		"Net worth",
		"Tax for 2030",
		"Accounts",
		"Spending in retirement",
	])
	expect(body).toContain("at Jun 2030")
	expect(body).toContain("3.38M")
	expect(body).toContain("Tax for 2030")
	expect(body).toContain(
		"Your accounts at 31 Oct 2030, the end of the plan year that holds Jun 2030, in the plan base.",
	)
})

mvpOnly("a future month shows the monthly row and the three cards the MVP shows", () => {
	const body = page("2030-06")
	expect(taggedCards(body)).toEqual(["Net worth", "Tax for 2030", "Accounts"])
	expect(body).toContain("at Jun 2030")
	expect(body).toContain("3.38M")
	expect(body).toContain("Tax for 2030")
	expect(body).toContain(
		"Your accounts at 31 Oct 2030, the end of the plan year that holds Jun 2030, in the plan base.",
	)
})

test("a What-if lens puts the cards back on the As-of month", async () => {
	setTestUrl("http://127.0.0.1/?scenario=base&at=2030-06")
	await openDemoSession("base")
	const body = render(OverviewPage, { props: { scenario: "base", at: "2030-06" } }).body
	expect(taggedCards(body)).toEqual([])
	expect(body).toContain("1.21M")
})
