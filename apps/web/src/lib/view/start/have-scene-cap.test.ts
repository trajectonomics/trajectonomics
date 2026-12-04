/** The picture's cap takes the largest bars on each side, so a large account late in the list keeps its bar. */
import { describe, expect, test } from "bun:test"
import type { HaveRow } from "./have"
import { HAVE_GROUP_CAP, haveScene } from "./have-scene"

const NAMES = { me: "Ton", partner: "Ploy" }

/** A row of a type, named and valued in order, for the cap's tests. */
function asset(index: number): HaveRow {
	return {
		key: `have-${index}`,
		tile: "bank",
		name: `Asset ${index}`,
		value: String(index * 1000),
		owner: "me",
	}
}

function debt(index: number): HaveRow {
	return {
		key: `owe-${index}`,
		tile: "loan",
		name: `Debt ${index}`,
		value: String(index * 1000),
		owner: "me",
	}
}

describe("the Have & owe picture's cap", () => {
	test("caps each side per group at the largest bars, lists the smallest as text, assets before debts", () => {
		const rows = [
			...Array.from({ length: HAVE_GROUP_CAP + 2 }, (_, index) => asset(index + 1)),
			...Array.from({ length: HAVE_GROUP_CAP + 2 }, (_, index) => debt(index + 1)),
		]
		const scene = haveScene({ listed: [], rows }, null, true, false, NAMES)
		expect(scene.groups[0]?.bars.filter((bar) => bar.side === "have")).toHaveLength(HAVE_GROUP_CAP)
		expect(scene.groups[0]?.bars.filter((bar) => bar.side === "owe")).toHaveLength(HAVE_GROUP_CAP)
		expect(scene.overflow).toEqual([
			"Ton: Asset 2 ฿2k",
			"Ton: Asset 1 ฿1k",
			"Ton: Debt 2 ฿2k owed",
			"Ton: Debt 1 ฿1k owed",
		])
	})

	test("draws a ฿990k account ninth in the list and states the smallest instead", () => {
		const rows: HaveRow[] = [
			...Array.from({ length: HAVE_GROUP_CAP }, (_, index) => asset(index + 1)),
			{ key: "have-9", tile: "bank", name: "Fund", value: "990000", owner: "me" },
		]
		const scene = haveScene({ listed: [], rows }, null, true, false, NAMES)
		const drawn = scene.groups[0]?.bars ?? []
		expect(drawn.find((bar) => bar.key === "have-9")?.size).toBe(100)
		expect(drawn.map((bar) => bar.key)).not.toContain("have-1")
		expect(scene.overflow).toEqual(["Ton: Asset 1 ฿1k"])
	})

	test("never drops a debt because the assets filled their cap", () => {
		const rows = [
			...Array.from({ length: HAVE_GROUP_CAP + 1 }, (_, index) => asset(index + 1)),
			debt(1),
		]
		const group = haveScene({ listed: [], rows }, null, true, false, NAMES).groups[0]
		expect(group?.bars.filter((bar) => bar.side === "owe")).toHaveLength(1)
	})
})
