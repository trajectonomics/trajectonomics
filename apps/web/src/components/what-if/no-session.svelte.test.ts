import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { type Component, createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { currentSearch } from "../../client/location.svelte"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { ViewingDraft } from "../../client/viewing-date.svelte"
import { useSessionHooks } from "../../client/what-if.test-support"
import type { ProjectionRun } from "../../lib/contract"
import { assumedCard } from "../../lib/view/assumed/card"
import { planAssumed } from "../../lib/view/assumed/snapshot"
import { parseTerms } from "../../lib/view/compare"
import { householdOf, personNames } from "../../lib/view/item-names"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import { milestonePlanOf } from "../../lib/view/milestones/plan"
import { netWorthFocusView } from "../../lib/view/net-worth/focus"
import { netWorthPageView } from "../../lib/view/net-worth/page"
import { focusOf } from "../../lib/view/overview/focus"
import { focusLine } from "../../lib/view/overview/focus-line"
import { greetingOf } from "../../lib/view/overview/greeting"
import { heroOf } from "../../lib/view/overview/hero"
import { homePlan } from "../../lib/view/overview/scenario"
import { overviewView } from "../../lib/view/overview/view"
import { LOADING } from "../../lib/view/state"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import { netWorthAt } from "../../lib/view/viewing-date/rows"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import AssumedCard from "../assumed/AssumedCard.svelte"
import ComparePanel from "../compare/ComparePanel.svelte"
import MilestoneFocus from "../milestones/MilestoneFocus.svelte"
import MilestonesBody from "../milestones/MilestonesBody.svelte"
import MilestonesView from "../milestones/MilestonesView.svelte"
import NetWorthContent from "../net-worth/NetWorthContent.svelte"
import NetWorthFocus from "../net-worth/NetWorthFocus.svelte"
import PnlCard from "../net-worth/PnlCard.svelte"
import OverviewFocus from "../overview/OverviewFocus.svelte"
import OverviewGreeting from "../overview/OverviewGreeting.svelte"
import OverviewGrid from "../overview/OverviewGrid.svelte"
import ComparePage from "../pages/ComparePage.svelte"
import NetWorthPage from "../pages/NetWorthPage.svelte"
import OverviewPage from "../pages/OverviewPage.svelte"
import RecordValues from "../record-values/RecordValues.svelte"
import MonthPicker from "../ui/MonthPicker.svelte"
import PageShell from "../ui/PageShell.svelte"
import ReadView from "../ui/ReadView.svelte"
import { milestonePageProps } from "./milestone-page.test-support"

useSessionHooks()

// The Snapshot store is shared by every test file in the process, so it is put back as it was.
afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => replaceSnapshot(DEMO))

/**
 * A body without Svelte's comment markers and whitespace: what a browser shows. Generated ids are reduced to one
 * placeholder, because a page that adds a `$props.id()` control shifts the counter for the drawers rendered after
 * it, while the reference pieces are rendered on their own.
 */
function shown(body: string): string {
	return body
		.replace(/<!--.*?-->/gs, "")
		.replace(/>\s+</g, "><")
		.replace(/(id|for|aria-labelledby|aria-controls)="s\d+(?:-[^"]*)?"/g, '$1="sN"')
}

/** Markup as a snippet, so a reference page is built from the pieces the page is built from. */
// biome-ignore lint/suspicious/noExplicitAny: a test renders components whose props differ.
function bodyOf(component: Component<any>, props: Record<string, unknown>): string {
	return render(component, { props }).body
}

const MARK = "<i>content</i>"

/** The page's frame (its icon and heading) with `content` where the page puts its own, any art beside the title, and any control beside it. */
function framed(title: string, content: string, art?: string, viewing = ""): string {
	const mark = createRawSnippet(() => ({ render: () => MARK }))
	const leading = createRawSnippet(() => ({ render: () => art ?? "" }))
	const props: Record<string, unknown> =
		art === undefined ? { title, children: mark } : { title, children: mark, leading }
	if (viewing !== "") {
		props["viewing"] = createRawSnippet(() => ({ render: () => viewing }))
	}
	return shown(bodyOf(PageShell, props)).replace(MARK, shown(content))
}

/**
 * A page with no What-if session renders its content alone: no spacing wrapper is left behind for a panel that
 * is not there. Each reference is the page's frame around the pieces the page is made of, so it is the page
 * as it was before it had a What-if branch.
 */
describe("with no session, a page is its content and nothing more", () => {
	test("Milestones", () => {
		const read = DEMO.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo lacks base")
		const show = DEMO.reads.documents["base"]
		if (show === undefined || !show.ok) throw new Error("the Demo lacks its base plan")
		const plan = milestonePlanOf("base", show.data, DEMO.params.asOf)
		const body = bodyOf(MilestonesBody, {
			run: read.data satisfies ProjectionRun,
			argv: read.argv,
			terms: "both",
			onTerms: () => {},
			plan,
			editable: false,
		})
		const chance = DEMO.reads.chance["base"]
		const focus = bodyOf(MilestoneFocus, {
			run: read.data,
			asOf: DEMO.params.asOf,
			chance: chance?.ok === true ? chance.data : null,
		})
		const inner = createRawSnippet(() => ({
			render: () => `<div class="space-y-8">${focus}${body}</div>`,
		}))
		const reference = bodyOf(ReadView, { read, label: "Milestones of base", children: inner })
		const page = bodyOf(MilestonesView, milestonePageProps("base"))
		expect(shown(page)).toBe(shown(reference))
	})

	test("Net worth", () => {
		const view = netWorthPageView(DEMO, "base", "2026-10")
		const focus = bodyOf(NetWorthFocus, {
			focus: netWorthFocusView(
				view.at,
				"2026-10",
				{ name: "base", currency: view.currency },
				view.history,
				false,
			),
			wealth: view.wealth,
		})
		const cards = `<div class="space-y-8">${bodyOf(PnlCard, { pnl: view.pnl })}${bodyOf(RecordValues, { snapshot: DEMO })}${bodyOf(NetWorthContent, { view })}</div>`
		const content = `<div class="space-y-8">${focus}${cards}</div>`
		const range = viewingRange(DEMO.params)
		const viewing = bodyOf(MonthPicker, {
			month: viewingMonth("", range),
			range,
			onPick: () => {},
			jumps: pickerJumps(DEMO, "base"),
		})
		const page = bodyOf(NetWorthPage, { scenario: "base", at: "", onAt: () => {} })
		expect(shown(page)).toBe(framed("Net worth", content, undefined, viewing))
	})

	test("Compare", () => {
		const content = bodyOf(ComparePanel, {
			compare: DEMO.reads.compare,
			projections: DEMO.reads.projections,
			terms: parseTerms("nominal"),
			onTerms: () => {},
		})
		const page = bodyOf(ComparePage, { terms: "nominal", onTerms: () => {} })
		expect(shown(page)).toBe(framed("Compare plans", content))
	})

	test("Home", () => {
		const plan = homePlan(DEMO, "")
		const projection = plan === null ? undefined : DEMO.reads.projections[plan]
		const focus = focusOf(DEMO, "")
		const run = projection?.ok === true ? projection.data : null
		const people = personNames(householdOf(DEMO, plan))
		const hero = heroOf(DEMO, "")
		const assumed = planAssumed(DEMO, plan, currentSearch())
		const card =
			assumed === null ? null : assumedCard(assumed.items, assumed.groups, currentSearch())
		const range = viewingRange(DEMO.params)
		const month = viewingMonth("", range)
		const marker = {
			month,
			range,
			draft: new ViewingDraft(),
			at: netWorthAt(DEMO, plan ?? "", month),
			jumps: pickerJumps(DEMO, "")?.reached ?? [],
		}
		const content = `<div class="space-y-6">${bodyOf(OverviewFocus, { focus, line: focusLine(DEMO, plan, run), run, people, warnings: hero?.warnings ?? [], warningsLabel: hero?.warningsLabel ?? null, marker })}<div></div><p role="status" class="sr-only"></p>${bodyOf(AssumedCard, { view: card })}${bodyOf(OverviewGrid, { view: overviewView(DEMO, "") })}</div>`
		const page = bodyOf(OverviewPage, { scenario: "" })
		expect(shown(page)).toBe(framed(greetingOf(DEMO), content, bodyOf(OverviewGreeting, {})))
	})
})
