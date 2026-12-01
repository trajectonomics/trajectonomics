// The version chain a save-setup's own writes leave (web ADR 0053): another writer between them breaks it.
import { describe, expect, test } from "bun:test"
import { leftOf, seedOf } from "./serve-setup-resume"

const answer = (status: string, version: number, id: string) => ({
	status,
	scenario: { contentHash: `hash-${version}`, version, id },
})

describe("the version chain of a save's own writes", () => {
	test("continues on an update whose every write states the previous version plus one", () => {
		const seed = seedOf({ version: 4, id: "plan-a" })
		const first = leftOf(null, answer("updated", 5, "plan-a"), seed)
		const second = leftOf(first, answer("updated", 6, "plan-a"), seed)
		expect(second).toMatchObject({ version: 6, id: "plan-a", broken: false })
	})

	test("breaks when a write skips a version, as another writer between them makes it", () => {
		const seed = seedOf({ version: 4, id: "plan-a" })
		const first = leftOf(null, answer("updated", 5, "plan-a"), seed)
		expect(leftOf(first, answer("updated", 7, "plan-a"), seed)?.broken).toBe(true)
	})

	// Mutation: drop the id check, and a plan deleted and made again (its version restarts at 1) continues the chain.
	test("breaks on a create when the plan was deleted and made again between its writes", () => {
		const seed = seedOf(null)
		const created = leftOf(null, answer("created", 1, "plan-a"), seed)
		expect(created).toMatchObject({ version: 1, id: "plan-a", broken: false })
		const again = leftOf(created, answer("updated", 2, "plan-b"), seed)
		expect(again?.broken).toBe(true)
	})
})
