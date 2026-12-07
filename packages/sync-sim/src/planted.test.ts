import { describe, expect, test } from "bun:test"
import { runSeed } from "./run"
import type { Bug } from "./types"

/** The first seed in 1..200 (the PR budget) whose run with the planted bug fails with `kind`. */
function firstFailure(bug: Bug, kind: string): number | undefined {
	for (let seed = 1; seed <= 200; seed++) {
		const result = runSeed(seed, 500, bug)
		if (result.failures.some((failure) => failure.kind === kind)) return seed
	}
	return undefined
}

describe("the planted bugs (ADR 0008)", () => {
	test("a device that breaks merge ties the wrong way diverges from the others", () => {
		expect(firstFailure("tie", "divergence")).toBeDefined()
	}, 120_000)

	test("a relay that acknowledges a change and drops it loses an edit", () => {
		expect(firstFailure("drop-ack", "lost-edit")).toBeDefined()
	}, 120_000)
})
