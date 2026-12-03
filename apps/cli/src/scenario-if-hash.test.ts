// `--if-hash`: a write names the contentHash its caller read, and is refused over a plan that has moved on
// (cli ADR-0055). Each refusal writes nothing, dry or real.
import { describe, expect, it } from "bun:test"
import { seedBase, shown } from "./scenario-household-support"
import {
	applyScenario,
	errorOf,
	resultOf,
	rowOf,
	scenario,
	scenarioHome,
} from "./scenario-test-support"
import { SCENARIO_DOCUMENT } from "./store/testing"
import { capture } from "./test-support"

const STALE = "jcs1:sha256:0000000000000000000000000000000000000000000000000000000000000000"

describe("scenario apply --if-hash", () => {
	it("refuses a write over a plan whose contentHash moved on, with its own code, and writes nothing", async () => {
		const home = scenarioHome()
		const before = await seedBase(home)
		// Another process changes the plan: the page's copy is now stale.
		const other = { ...SCENARIO_DOCUMENT, economy: { inflation: 100 } }
		await applyScenario(home, "base", other)
		const stored = await shown(home)
		const res = await applyScenario(home, "base", SCENARIO_DOCUMENT, [
			"--if-hash",
			before.contentHash,
		])

		expect(res.code).toBe(5)
		const error = errorOf(res)
		expect(error).toMatchObject({
			code: "scenario_changed",
			exitCode: 5,
			path: "--if-hash",
			details: {
				expectedHash: before.contentHash,
				storedHash: stored.contentHash,
			},
		})
		expect(error.hint).toContain(stored.contentHash)
		expect(error.hint).toContain("openretire scenario show base")
		expect(await shown(home)).toEqual(stored)
	})

	it("quotes a plan name with a space in the stale-hash hint", async () => {
		const home = scenarioHome()
		await applyScenario(home, "my plan", SCENARIO_DOCUMENT)
		const before = await shown(home, "my plan")
		await applyScenario(home, "my plan", {
			...SCENARIO_DOCUMENT,
			economy: { inflation: 100 },
		})
		const stored = await shown(home, "my plan")
		const res = await applyScenario(home, "my plan", SCENARIO_DOCUMENT, [
			"--if-hash",
			before.contentHash,
		])
		expect(res.code).toBe(5)
		expect(errorOf(res).hint).toBe(
			`The stored contentHash of "my plan" is ${stored.contentHash}. Run "openretire scenario show 'my plan'" to read the plan again, then write the change to what it prints.`,
		)
	})

	it("refuses a dry run over a moved plan the same way, and rolls nothing forward", async () => {
		const home = scenarioHome()
		const before = await seedBase(home)
		await applyScenario(home, "base", {
			...SCENARIO_DOCUMENT,
			economy: { inflation: 100 },
		})
		const stored = await shown(home)
		const res = await applyScenario(home, "base", SCENARIO_DOCUMENT, [
			"--if-hash",
			before.contentHash,
			"--dry-run",
		])
		expect(res.code).toBe(5)
		expect(errorOf(res).code).toBe("scenario_changed")
		expect(await shown(home)).toEqual(stored)
	})

	it("refuses a hash for a plan that is not stored, and names no stored hash", async () => {
		const home = scenarioHome()
		const res = await applyScenario(home, "ghost", SCENARIO_DOCUMENT, ["--if-hash", STALE])
		expect(res.code).toBe(5)
		const error = errorOf(res)
		expect(error).toMatchObject({
			code: "scenario_changed",
			details: { storedHash: null },
		})
		expect(error.hint).toContain("openretire scenario list")
		const list = resultOf(await scenario(home, ["list"]))
		expect(list.scenarios).toEqual([])
	})

	it("writes when the stored contentHash is the one the caller read", async () => {
		const home = scenarioHome()
		const before = await seedBase(home)
		const changed = { ...SCENARIO_DOCUMENT, economy: { inflation: 100 } }
		const res = await applyScenario(home, "base", changed, ["--if-hash", before.contentHash])
		expect(res.code).toBe(0)
		const data = resultOf(res)
		expect(data.status).toBe("updated")
		const row = rowOf(data)
		expect(row.version).toBe(2)
		expect(row.document).toMatchObject({ economy: { inflation: 100 } })
	})

	it("reports an unchanged plan as unchanged when the hash matches, and writes nothing", async () => {
		const home = scenarioHome()
		const before = await seedBase(home)
		const res = await applyScenario(home, "base", SCENARIO_DOCUMENT, [
			"--if-hash",
			before.contentHash,
		])
		expect(res.code).toBe(0)
		expect(resultOf(res).status).toBe("unchanged")
	})

	it("without the flag, a moved plan is written over as before", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await applyScenario(home, "base", {
			...SCENARIO_DOCUMENT,
			economy: { inflation: 100 },
		})
		const res = await applyScenario(home, "base", SCENARIO_DOCUMENT)
		expect(res.code).toBe(0)
		expect(resultOf(res).status).toBe("updated")
	})

	it("is refused with --template, which writes nothing", async () => {
		const res = await capture(["scenario", "apply", "--template", "--if-hash", STALE, "--json"], {
			TRAJ_HOME: scenarioHome(),
		})
		expect(res.code).toBe(2)
		expect(errorOf(res)).toMatchObject({
			code: "invalid_input",
			path: "--if-hash",
		})
	})
})
