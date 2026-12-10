import { describe, expect, test } from "bun:test"
import { FLOW_FILL, FLOW_LINK_OPACITY } from "./flow-style"

/** The fill opacity a diluted step may not drop under and still clear 3:1 on cream, by hue. */
const FLOOR: Readonly<Record<string, number>> = { success: 70, accent: 75 }

function fillOpacityOf(fill: string): number {
	const match = /fill-(success|accent)(?:\/(\d+))?$/.exec(fill)
	if (match === null) throw new Error(`not a diluted success or accent fill: ${fill}`)
	const hue = match[1] ?? ""
	const step = match[2] === undefined ? 100 : Number(match[2])
	expect(step).toBeGreaterThanOrEqual(FLOOR[hue] ?? 100)
	return step / 100
}

describe("FLOW_FILL", () => {
	test("every diluted band clears its hue's floor, and its link keeps the fill's strength", () => {
		for (const [kind, fill] of Object.entries(FLOW_FILL)) {
			if (kind === "unmet") continue
			expect(FLOW_LINK_OPACITY[kind as keyof typeof FLOW_LINK_OPACITY]).toBe(fillOpacityOf(fill))
		}
	})

	test("unmet stays a dashed destructive outline with no fill", () => {
		expect(FLOW_FILL.unmet).toBe("fill-none stroke-destructive [stroke-dasharray:4_3]")
	})

	test("the steps keep their order above the floor", () => {
		const success = ["payout", "employer", "withdrawal", "income", "drawn"] as const
		const accent = ["tax", "left-over", "saving", "spending"] as const
		for (const steps of [success, accent]) {
			for (let at = 1; at < steps.length; at += 1) {
				const before = FLOW_LINK_OPACITY[steps[at - 1] ?? "tax"]
				const after = FLOW_LINK_OPACITY[steps[at] ?? "tax"]
				expect(after).toBeGreaterThanOrEqual(before)
			}
		}
		expect(FLOW_LINK_OPACITY.refund).toBe(FLOW_LINK_OPACITY.employer)
	})
})
