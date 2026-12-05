import { describe, expect, it } from "bun:test"
import { freePorts } from "./ports"

describe("freePorts", () => {
	it("returns two distinct loopback ports taken together", async () => {
		const ports = await freePorts(2)
		expect(ports).toHaveLength(2)
		expect(new Set(ports).size).toBe(2)
		for (const port of ports) {
			expect(Number.isInteger(port)).toBe(true)
			expect(port).toBeGreaterThan(0)
		}
	})
})
