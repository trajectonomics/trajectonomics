import { describe, expect, test } from "bun:test"
import { type RoutingSection, routingSectionIcon } from "./icons"

const SECTIONS: readonly RoutingSection[] = ["surplus", "contribute", "withdraw", "moves"]

describe("the Routing section's icon", () => {
	test("draws one of the navigation's icons for every section, and a different one for each", () => {
		const icons = SECTIONS.map(routingSectionIcon)
		expect(icons).toEqual(["trending-up", "wallet", "trending-down", "git-compare"])
		expect(new Set(icons).size).toBe(SECTIONS.length)
	})
})
