import { describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import type { Snapshot } from "../../lib/contract"
import type { SnapshotState } from "../../lib/view/state"
import PageFrame from "./PageFrame.svelte"

const shell = { title: "Net worth", pathname: "/net-worth/" }
const body = createRawSnippet(() => ({ render: () => "<p>body</p>" }))

function frame(state: SnapshotState) {
	return render(PageFrame, { props: { ...shell, state, children: body } })
}

describe("PageFrame", () => {
	test("shows the loading state while the figures are read", () => {
		const html = frame({ status: "loading" }).body
		expect(html).toContain("Loading…")
		expect(html).not.toContain("body")
	})

	test("leads with the demo, then explains both dates before the command", () => {
		const html = frame({ status: "missing", url: "/snapshot.json" }).body
		expect(html).toContain("Your plan starts here")
		expect(html).toContain('href="/net-worth/?demo=1"')
		const demo = html.indexOf("Try the demo")
		const line = html.indexOf("To see your own plan, run this in a terminal:")
		const asOf = html.indexOf("the date your figures are as of, usually today.")
		const horizon = html.indexOf("the last day to plan to, for example the year you turn 90.")
		const command = html.indexOf("openretire dashboard --as-of YYYY-MM-DD --horizon YYYY-MM-DD")
		expect(demo).toBeGreaterThan(-1)
		expect(demo).toBeLessThan(line)
		expect(line).toBeLessThan(asOf)
		expect(asOf).toBeLessThan(horizon)
		expect(horizon).toBeLessThan(command)
	})

	test("never names Snapshot, As-of or horizon without a plain explanation", () => {
		const html = frame({ status: "missing", url: "/snapshot.json" }).body
		expect(html).not.toContain("Snapshot")
		expect(html).not.toContain("As-of")
		expect(html).toContain("--as-of")
		expect(html).toContain("the date your figures are as of")
		expect(html).toContain("--horizon")
		expect(html).toContain("the last day to plan to")
	})

	test("says the figures could not be read, and lists the first problems", () => {
		const html = frame({
			status: "invalid",
			url: "/snapshot.json",
			reason: "is version 2; this Dashboard reads version 1",
			details: ["params.asOf: Required"],
		}).body
		expect(html).toContain("These figures could not be read")
		expect(html).toContain("/snapshot.json is version 2")
		expect(html).toContain('role="alert"')
		expect(html).toContain("params.asOf: Required")
		expect(html).toContain("openretire dashboard --as-of YYYY-MM-DD --horizon YYYY-MM-DD")
	})

	test("renders the body with the ready figures, and the heading", () => {
		const ready = { status: "ready", url: "/snapshot.json", snapshot: {} as Snapshot } as const
		const html = frame(ready).body
		expect(html).toContain("<p>body</p>")
		expect(html).toContain("<h1")
		expect(html).toContain("Net worth")
	})

	test("draws the page's own small mascot beside a ready heading", () => {
		const ready = { status: "ready", url: "/snapshot.json", snapshot: {} as Snapshot } as const
		const html = frame(ready).body
		expect(html).toContain("data-page-frame")
		expect(html).toContain('data-mascot="chart"')
		expect(html).toContain("data-page-mascot")
	})

	test("puts the page mascot in the header's top-right corner, after the heading", () => {
		const ready = { status: "ready", url: "/snapshot.json", snapshot: {} as Snapshot } as const
		const html = frame(ready).body
		const mascot = html.indexOf("data-page-mascot")
		expect(mascot).toBeGreaterThan(html.indexOf("</h1>"))
		const afterMascot = html.slice(mascot).split("</header>")[0] ?? ""
		expect(afterMascot).not.toContain("<div")
		expect(afterMascot).not.toContain("<button")
		expect(afterMascot).not.toContain("<a ")
	})

	test("never draws the header mascot before the figures are ready", () => {
		for (const state of [
			{ status: "loading" },
			{ status: "missing", url: "/snapshot.json" },
			{
				status: "invalid",
				url: "/snapshot.json",
				reason: "is not a Snapshot",
				details: [],
			},
		] satisfies SnapshotState[]) {
			expect(frame(state).body).not.toContain("data-page-mascot")
		}
	})

	test("leaves the heading to a leading snippet without a second mascot", () => {
		const leading = createRawSnippet(() => ({ render: () => "<span>greeting</span>" }))
		const ready = { status: "ready", url: "/snapshot.json", snapshot: {} as Snapshot } as const
		const html = render(PageFrame, {
			props: { ...shell, state: ready, children: body, leading },
		}).body
		expect(html).toContain("<span>greeting</span>")
		expect(html).not.toContain("data-page-mascot")
	})
})
