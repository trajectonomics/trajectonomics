import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import HaveScene from "./HaveScene.svelte"

const SCENE: Scene = {
	groups: [
		{
			owner: "me",
			bars: [
				{ key: "have-a", text: "Savings ฿1,000.00", side: "have", size: 50 },
				{ key: "owe-b", text: "Loan ฿1,000.00 owed", side: "owe", size: 50 },
			],
		},
	],
	overflow: [],
	netWorth: "Net worth: ฿0.00",
	summary: ["Savings ฿1,000.00", "Loan ฿1,000.00 owed", "Net worth: ฿0.00"],
}

function renderScene(scene: Scene = SCENE): string {
	return render(HaveScene, { props: { scene, people: [] } }).body
}

/** The opening tag of the one element that states the attribute. */
function tagWith(body: string, attribute: string): string {
	const found = new RegExp(`<[^>]*${attribute}[^>]*>`).exec(body)
	if (found === null) throw new Error(`no element states ${attribute}`)
	return found[0]
}

/** The one height class a bar area states. */
function heightClass(body: string, side: "have" | "owe"): string {
	const found = /\bh-\d+\b/.exec(tagWith(body, `data-bar-area="${side}"`))
	if (found === null) throw new Error(`the ${side} area states no height`)
	return found[0]
}

/** One bar column's rendered chunk: its bar, its label, and the words of a name beside its own bar. */
function column(body: string, key: string): string {
	const start = body.indexOf(`data-bar-column="${key}"`)
	const next = body.indexOf('data-bar-column="', start + 1)
	return body.slice(start, next === -1 ? undefined : next)
}

describe("the Have & owe picture's bar areas", () => {
	test("draw an asset and a debt of equal amounts at one style height in one height class", () => {
		const body = renderScene()
		expect(heightClass(body, "have")).toBe(heightClass(body, "owe"))
		expect(heightClass(body, "have")).toMatch(/^h-\d+$/)
		expect(tagWith(body, 'data-bar="have-a"')).toContain("height: 50%")
		expect(tagWith(body, 'data-bar="owe-b"')).toContain("height: 50%")
	})

	test("put each label in its own bar's column, above an asset and below a debt", () => {
		const body = renderScene()
		expect(column(body, "have-a")).toContain('data-bar-text="have-a"')
		expect(column(body, "have-a")).toContain('data-bar="have-a"')
		expect(column(body, "have-a")).toContain("bottom: calc(50% + 0.25rem)")
		expect(column(body, "owe-b")).toContain('data-bar-text="owe-b"')
		expect(column(body, "owe-b")).toContain('data-bar="owe-b"')
		expect(column(body, "owe-b")).toContain("top: calc(50% + 0.25rem)")
	})

	test("hide the drawn bars and labels from a screen reader, and keep one sr-only summary", () => {
		const body = renderScene()
		expect(tagWith(body, 'data-bar-area="have"')).toContain('aria-hidden="true"')
		expect(tagWith(body, 'data-bar-area="owe"')).toContain('aria-hidden="true"')
		expect(body.match(/class="sr-only"/g)?.length).toBe(1)
		for (const line of SCENE.summary) expect(body).toContain(`<li>${line}</li>`)
	})

	test("list the bars past a group's cap under the picture, assets first and then debts", () => {
		const body = renderScene({
			...SCENE,
			overflow: ["Asset 9 ฿9,000", "Debt 9 ฿9,000 owed"],
		})
		expect(body).toContain('<li class="wrap-anywhere">Asset 9 ฿9,000</li>')
		expect(body).toContain('<li class="wrap-anywhere">Debt 9 ฿9,000 owed</li>')
	})
})
