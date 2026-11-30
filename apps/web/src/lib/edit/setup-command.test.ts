import { describe, expect, test } from "bun:test"
import { setupCommands } from "./setup-command"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupDocument } from "./setup-document"
import type { SetupEdit } from "./setup-edit"
import { SETUP_HASH, setupBody, TEMPLATE } from "./setup-fixtures.test-support"
import { setupHousehold } from "./setup-household"

/** The calls of one save, from its answers. */
function commands(body: SetupEdit) {
	const built = setupDocument(TEMPLATE, body)
	if (!built.ok) throw new Error(built.error.code)
	return setupCommands(body, built.document, setupHousehold(body))
}

const flags = (dryRun: boolean) => (dryRun ? ["--dry-run", "--json"] : ["--json"])

describe("the save-setup argv", () => {
	test("a create reads the template, applies dry and real, writes the household dry and real, then marks main", () => {
		const body = setupBody()
		const built = setupDocument(TEMPLATE, body)
		if (!built.ok) throw new Error(built.error.code)
		const household = setupHousehold(body)
		expect(commands(body)).toEqual([
			{ argv: ["scenario", "apply", "--template", "--as-of", "2026-12-01", "--decimal", "--json"] },
			{
				argv: ["scenario", "apply", "My plan", "--file", "-", "--decimal", ...flags(true)],
				stdin: JSON.stringify(built.document),
			},
			{
				argv: ["scenario", "apply", "My plan", "--file", "-", "--decimal", ...flags(false)],
				stdin: JSON.stringify(built.document),
			},
			{
				argv: ["scenario", "household", "My plan", "--file", "-", ...flags(true)],
				stdin: JSON.stringify(household),
			},
			{
				argv: ["scenario", "household", "My plan", "--file", "-", ...flags(false)],
				stdin: JSON.stringify(household),
			},
			{ argv: ["scenario", "main", "My plan", "--json"] },
		])
	})

	test("an update names the hash it read on both applies, and runs no main write", () => {
		const body = coupleBody({ expect: { contentHash: SETUP_HASH } })
		const steps = commands(body)
		expect(steps).toHaveLength(5)
		for (const step of steps.slice(1, 3)) {
			expect(step.argv).toEqual([
				"scenario",
				"apply",
				"My plan",
				"--file",
				"-",
				"--decimal",
				"--if-hash",
				SETUP_HASH,
				...flags(step === steps[1]),
			])
		}
		expect(steps.some((step) => step.argv[1] === "main")).toBe(false)
		expect(steps[3]?.argv).not.toContain("--if-hash")
	})
})
