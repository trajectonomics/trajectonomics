import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import HaveScene from "./HaveScene.svelte"

const SCENE: Scene = {
	groups: [
		{
			owner: "me",
			name: "Ton",
			bars: [
				{
					key: "have-a",
					name: "Savings",
					amount: "฿1k",
					exact: "฿1,000.00",
					side: "have",
					size: 50,
				},
				{
					key: "owe-b",
					name: "Loan",
					amount: "฿1k owed",
					exact: "฿1,000.00 owed",
					side: "owe",
					size: 50,
				},
			],
		},
		{ owner: "partner", name: "Ploy", bars: [] },
	],
	overflow: ["Ton: Asset 9 ฿9,000"],
	netWorth: "Net worth: ฿0.00",
	summary: ["Ton: Savings ฿1,000.00", "Ton: Loan ฿1,000.00 owed", "Net worth: ฿0.00"],
}

function renderScene(): string {
	return render(HaveScene, { props: { scene: SCENE, people: [] } }).body
}

/** The opening tag of the one element that states the attribute. */
function tagWith(body: string, attribute: string): string {
	const found = new RegExp(`<[^>]*${attribute}[^>]*>`).exec(body)
	if (found === null) throw new Error(`no element states ${attribute}`)
	return found[0]
}

describe("the Have & owe picture", () => {
	test("draws an asset and a debt of equal amounts at one width, in equal halves", () => {
		const body = renderScene()
		expect(tagWith(body, 'data-bar="have-a"')).toContain("width: 50%")
		expect(tagWith(body, 'data-bar="owe-b"')).toContain("width: 50%")
		expect(body.match(/class="grid grid-cols-2"/g)?.length).toBe(2)
	})

	test("fills an asset in chart-1 and outlines a debt in chart-5", () => {
		const body = renderScene()
		expect(tagWith(body, 'data-bar="have-a"')).toContain("bg-chart-1")
		expect(tagWith(body, 'data-bar="owe-b"')).toContain("border-chart-5")
	})

	// An amount that may wrap can break between its digits and its word; the exact figure stays in the title.
	test("keeps each amount on one line, compact, with its exact figure in the title", () => {
		const body = renderScene()
		expect(body).toMatch(/<span class="wrap-anywhere">Savings<\/span>/)
		expect(body).toMatch(
			/<span class="whitespace-nowrap" data-amount[^>]*title="฿1,000\.00 owed">฿1k owed</,
		)
		expect(tagWith(body, 'data-bar-text="have-a"')).not.toContain("wrap-anywhere")
	})

	test("heads only a group that holds a bar, and draws one zero line", () => {
		const body = renderScene()
		expect(body.match(/data-bar-heading/g)?.length).toBe(1)
		expect(body.match(/data-zero-line/g)?.length).toBe(1)
	})

	// A drawing a screen reader reads says every line twice.
	test("hides the whole drawing, the overflow and the net worth, and keeps one sr-only summary", () => {
		const body = renderScene()
		expect(tagWith(body, "data-have-scene")).toContain('aria-hidden="true"')
		const summary = body.indexOf('class="sr-only"')
		expect(body.match(/class="sr-only"/g)?.length).toBe(1)
		expect(body.indexOf("data-net-worth")).toBeLessThan(summary)
		expect(body.indexOf("Ton: Asset 9")).toBeLessThan(summary)
		for (const line of SCENE.summary) expect(body.slice(summary)).toContain(`<li>${line}</li>`)
	})

	test("lists the bars past a group's cap under the picture", () => {
		expect(renderScene()).toContain('<li class="wrap-anywhere">Ton: Asset 9 ฿9,000</li>')
	})
})
