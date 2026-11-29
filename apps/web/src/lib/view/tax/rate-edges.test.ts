import { describe, expect, test } from "bun:test"
import { pickEdges } from "./rate-edges"

const at = (x: number, amount = `${x}`) => ({ key: `edge-${x}`, amount, x })

describe("pickEdges", () => {
	test("always keeps the taxable income's marker", () => {
		expect(pickEdges([], { amount: "400000.00", x: 80 })).toEqual([
			{ key: "marker", amount: "400000.00", x: 80, align: "middle", marker: true },
		])
		expect(pickEdges([at(20)], { amount: "0.00", x: 0 })[0]?.marker).toBe(true)
	})

	test("drops an edge within the gap of a label already kept, reading right to left", () => {
		const edges = [at(20), at(60), at(90), at(92)]
		expect(pickEdges(edges, { amount: "400000.00", x: 80 })).toEqual([
			{ key: "edge-20", amount: "20", x: 20, align: "middle", marker: false },
			{ key: "edge-60", amount: "60", x: 60, align: "middle", marker: false },
			{ key: "marker", amount: "400000.00", x: 80, align: "middle", marker: true },
			{ key: "edge-92", amount: "92", x: 92, align: "middle", marker: false },
		])
	})

	test("an edge exactly the gap away is kept, and a narrower gap keeps fewer", () => {
		expect(pickEdges([at(68)], { amount: "x", x: 80 })).toHaveLength(2)
		expect(pickEdges([at(69)], { amount: "x", x: 80 })).toHaveLength(1)
		expect(pickEdges([at(60)], { amount: "x", x: 80 }, 20)).toHaveLength(2)
	})

	test("aligns labels at the edges of the plot and in its middle", () => {
		expect(pickEdges([at(0), at(50), at(100)], null)).toEqual([
			{ key: "edge-0", amount: "0", x: 0, align: "start", marker: false },
			{ key: "edge-50", amount: "50", x: 50, align: "middle", marker: false },
			{ key: "edge-100", amount: "100", x: 100, align: "end", marker: false },
		])
		expect(pickEdges([], { amount: "x", x: 0 })[0]?.align).toBe("start")
		expect(pickEdges([], { amount: "x", x: 100 })[0]?.align).toBe("end")
	})
})
