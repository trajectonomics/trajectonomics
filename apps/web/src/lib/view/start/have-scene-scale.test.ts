/** The picture's one scale, its sides and its owners (design): equal money is equal length on either side. */
import { describe, expect, test } from "bun:test"
import type { HaveAnswers, HaveListedRow, HaveRow } from "./have"
import { HAVE_GROUP_CAP, haveScene } from "./have-scene"

const NAMES = { me: "Ton", partner: "Ploy" }

function listed(id: string, side: "have" | "owe", amount: string): HaveListedRow {
	return { id, name: id, side, amount, owner: "me" }
}

function sceneOf(answers: HaveAnswers) {
	return haveScene(answers, null, true, true, NAMES)
}

/** Each drawn bar's side and width, by key. */
function widths(answers: HaveAnswers): Record<string, readonly [string, number]> {
	return Object.fromEntries(
		sceneOf(answers).groups.flatMap((group) =>
			group.bars.map((bar) => [bar.key, [bar.side, bar.size]]),
		),
	)
}

describe("the Have & owe picture's one scale", () => {
	// A scale per side draws the smaller debt at the full half.
	test("fills the half with the largest amount, and sizes the other side against it", () => {
		const rows = [listed("asset", "have", "500000.00"), listed("debt", "owe", "-300000.00")]
		expect(widths({ listed: rows, rows: [] })).toEqual({
			asset: ["have", 100],
			debt: ["owe", 60],
		})
	})

	test("gives equal amounts on the two sides equal widths, across owners", () => {
		const answers: HaveAnswers = {
			listed: [
				{ ...listed("asset", "have", "500.00"), owner: "partner" },
				{ ...listed("debt", "owe", "-500.00"), owner: "shared" },
				listed("large", "have", "1000.00"),
			],
			rows: [],
		}
		expect(widths(answers)).toEqual({
			large: ["have", 100],
			debt: ["owe", 50],
			asset: ["have", 50],
		})
	})

	test("lets the sign pick the side: overdrawn left, overpaid right", () => {
		const rows = [listed("overdrawn", "have", "-100.00"), listed("overpaid", "owe", "100.00")]
		expect(widths({ listed: rows, rows: [] })).toEqual({
			overpaid: ["have", 100],
			overdrawn: ["owe", 100],
		})
	})

	test("fills the half with the largest, which the cap keeps drawn, and states the smallest as text", () => {
		const rows: HaveRow[] = Array.from({ length: HAVE_GROUP_CAP + 1 }, (_, index) => ({
			key: `have-${index + 1}`,
			tile: "bank",
			name: `Asset ${index + 1}`,
			value: String((index + 1) * 1000),
			owner: "me",
		}))
		const drawn = widths({ listed: [], rows })
		expect(drawn[`have-${HAVE_GROUP_CAP + 1}`]).toEqual(["have", 100])
		expect(drawn["have-1"]).toBeUndefined()
		expect(sceneOf({ listed: [], rows }).overflow).toEqual(["Ton: Asset 1 ฿1k"])
	})

	test("prefixes each overflow line with its own owner", () => {
		const rows: HaveRow[] = (["me", "shared", "partner"] as const).flatMap((owner) =>
			Array.from({ length: HAVE_GROUP_CAP + 1 }, (_, index) => ({
				key: `${owner}-${index}`,
				tile: "bank" as const,
				name: `Bank ${index + 1}`,
				value: "1000",
				owner,
			})),
		)
		expect(sceneOf({ listed: [], rows }).overflow).toEqual([
			"Ton: Bank 9 ฿1k",
			"Shared: Bank 9 ฿1k",
			"Ploy: Bank 9 ฿1k",
		])
	})

	test("says whose every line of the screen reader's summary is", () => {
		const rows = [listed("asset", "have", "1.00")]
		expect(sceneOf({ listed: rows, rows: [] }).summary).toEqual(["Ton: asset ฿1.00"])
	})
})
