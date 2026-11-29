import { beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import type { AccuracyChecklist } from "../../lib/view/assumed/checklist"
import AssumedCard from "./AssumedCard.svelte"

/** A two-step card, with the second step either still to do or done. */
const checklist = (secondDone: boolean): AccuracyChecklist => ({
	steps: [
		{ key: "household", label: "Add your household", done: true, href: null },
		{
			key: "unlabelled",
			label: "Label each income for tax",
			done: secondDone,
			href: secondDone ? null : "/income/?scenario=base",
		},
	],
	done: secondDone ? 2 : 1,
	total: 2,
	complete: secondDone,
	percent: secondDone ? 100 : 50,
	listHref: "/projection/?scenario=base#assumed",
})

const body = (view: AccuracyChecklist | null) =>
	render(AssumedCard, { props: { checklist: view } }).body

beforeEach(() => setTestUrl("http://127.0.0.1/?scenario=base"))

describe("the Overview's accuracy checklist card", () => {
	test("draws nothing when the plan's assumed values cannot be read", () => {
		expect(body(null)).not.toContain("<section")
		expect(body(null)).not.toContain("Make this plan more accurate")
	})

	test("ticks done steps and links only the ones still to do", () => {
		const html = body(checklist(false))
		expect(html).toContain('aria-labelledby="assumed-card-title"')
		expect(html).toContain('id="assumed-card-title"')
		expect(html).toContain("Make this plan more accurate")
		expect(html).toMatch(/1 of 2 done/)
		expect(html).toMatch(/aria-valuenow="1"/)
		expect(html).toContain('class="h-1.5 rounded bg-muted"')
		expect(html).toContain("bg-success")
		expect(html).not.toContain("after:absolute")
		expect((html.match(/<li/g) ?? []).length).toBe(2)
		expect(html).toContain("Done: ")
		expect(html).toContain("To do: ")
		expect(html).toContain("text-success")
		expect(html).toContain("stroke-muted-foreground")
		expect(html).toContain("Add your household")
		expect(html).toContain("Label each income for tax →")
		expect((html.match(/<a /g) ?? []).length).toBe(2)
		expect(html).toContain('href="/income/?scenario=base"')
		expect(html).toContain('href="/projection/?scenario=base#assumed"')
		expect(html).toContain("What this plan assumes →")
		expect(html).not.toContain("outline-none")
	})

	test("replaces the list with one success-tinted line when every step is done", () => {
		const html = body(checklist(true))
		expect(html).toMatch(/2 of 2 done/)
		expect(html).toMatch(/aria-valuenow="2"/)
		expect(html).toContain("bg-success-soft")
		expect(html).toContain("Your plan uses your own numbers")
		expect(html).not.toContain("<li")
		expect(html).not.toContain("To do: ")
		expect((html.match(/<a /g) ?? []).length).toBe(1)
	})
})
