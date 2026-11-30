import { describe, expect, test } from "bun:test"
import { setupCommands } from "./setup-command"
import { coupleBody } from "./setup-couple-fixtures.test-support"
import { setupDocument } from "./setup-document"
import type { SetupEdit } from "./setup-edit"
import {
	SETUP_HASH,
	SETUP_HOUSEHOLD_HASH,
	setupBody,
	TEMPLATE,
} from "./setup-fixtures.test-support"
import { setupHousehold, strippedHousehold } from "./setup-household"

/** The calls of one save, from its answers and whether the Snapshot names the plan main. */
function commands(body: SetupEdit, isMain: boolean) {
	const built = setupDocument(TEMPLATE, body)
	if (!built.ok) throw new Error(built.error.code)
	return setupCommands(body, built.document, setupHousehold(body), isMain)
}

const flags = (dryRun: boolean) => (dryRun ? ["--dry-run", "--json"] : ["--json"])

describe("the save-setup argv", () => {
	test("a create reads the template, applies dry and real, writes the household dry and real, then marks main", () => {
		const body = setupBody()
		const built = setupDocument(TEMPLATE, body)
		if (!built.ok) throw new Error(built.error.code)
		const household = setupHousehold(body)
		expect(commands(body, false)).toEqual([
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

	test("an update writes the stripped household, applies dry and real with the hash, then the full household", () => {
		const body = coupleBody({
			expect: { contentHash: SETUP_HASH, householdHash: SETUP_HOUSEHOLD_HASH },
		})
		const built = setupDocument(TEMPLATE, body)
		if (!built.ok) throw new Error(built.error.code)
		const household = setupHousehold(body)
		const stripped = strippedHousehold(body)
		expect(stripped.anchors).toEqual([])
		expect(stripped.owners).toEqual([])
		expect(commands(body, true)).toEqual([
			{ argv: ["scenario", "apply", "--template", "--as-of", "2026-12-01", "--decimal", "--json"] },
			{
				argv: [
					"scenario",
					"household",
					"My plan",
					"--file",
					"-",
					"--if-hash",
					SETUP_HOUSEHOLD_HASH,
					...flags(false),
				],
				stdin: JSON.stringify(stripped),
			},
			{
				argv: [
					"scenario",
					"apply",
					"My plan",
					"--file",
					"-",
					"--decimal",
					"--if-hash",
					SETUP_HASH,
					...flags(true),
				],
				stdin: JSON.stringify(built.document),
			},
			{
				argv: [
					"scenario",
					"apply",
					"My plan",
					"--file",
					"-",
					"--decimal",
					"--if-hash",
					SETUP_HASH,
					...flags(false),
				],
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
		])
	})

	test("an update whose plan is not main marks it main last, after the full household", () => {
		const body = coupleBody({
			expect: { contentHash: SETUP_HASH, householdHash: SETUP_HOUSEHOLD_HASH },
		})
		const steps = commands(body, false)
		expect(steps).toHaveLength(7)
		expect(steps.at(-1)).toEqual({ argv: ["scenario", "main", "My plan", "--json"] })
		expect(steps.filter((step) => step.argv[1] === "main")).toHaveLength(1)
	})
})
