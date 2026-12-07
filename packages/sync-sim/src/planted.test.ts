import { describe, expect, test } from "bun:test"
import { runSeed } from "./run"
import type { Bug } from "./types"

/** The first seed in 1..200 that fails with the planted bug, and the kinds it failed with. */
function firstFailure(
	bug: Bug,
): { readonly seed: number; readonly kinds: readonly string[] } | undefined {
	for (let seed = 1; seed <= 200; seed++) {
		const result = runSeed(seed, 500, bug)
		if (!result.ok) return { seed, kinds: result.failures.map((failure) => failure.kind) }
	}
	return undefined
}

describe("the planted bugs (ADR 0008)", () => {
	test("a device that breaks merge ties the wrong way diverges from the others", () => {
		const found = firstFailure("tie")
		expect(found?.kinds).toContain("divergence")
	}, 120_000)

	test("a relay that acknowledges a change and drops it loses an edit", () => {
		const found = firstFailure("drop-ack")
		expect(found?.kinds).toContain("lost-edit")
	}, 120_000)
})
