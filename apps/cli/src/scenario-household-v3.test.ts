import { describe, expect, it } from "bun:test"
import { backupPath } from "./backup/testing"
import { baseFlags, projection, projectionHome } from "./projection/testing"
import { canonicalHousehold } from "./scenario/household/model"
import { seedBase, setHousehold, shown } from "./scenario-household-support"
import { V1, V2, V3 } from "./scenario-household-v3-support"
import { resultOf, scenarioHome } from "./scenario-test-support"
import { capture } from "./test-support"

/** The `household` value a Scenario's export line carries, as canonical text. */
async function exportedHousehold(home: string): Promise<string> {
	const out = backupPath()
	const res = await capture(["export", "--format", "jsonl", "--out", out, "--json"], {
		TRAJ_HOME: home,
	})
	expect(res.code).toBe(0)
	const text = await Bun.file(`${out}/traj.jsonl`).text()
	const line = text.split("\n").find((entry) => entry.includes('"record":"scenario"')) ?? ""
	const match = /"household":(\{.*\}),"tax":/.exec(line)
	return match?.[1] ?? ""
}

describe("scenario household, version 3", () => {
	it("round-trips a full version 3 household through the command and scenario show", async () => {
		const home = scenarioHome()
		await seedBase(home)
		const res = await setHousehold(home, V3)
		expect(res.code).toBe(0)
		expect(resultOf(res).scenario.household).toEqual(V3)
		expect((await shown(home)).household).toEqual(V3)
	})

	it("keeps the bytes of a version 1 household", async () => {
		const home = scenarioHome()
		await seedBase(home)
		expect((await setHousehold(home, V1)).code).toBe(0)
		expect(resultOf(await setHousehold(home, V1)).status).toBe("unchanged")
		expect(await exportedHousehold(home)).toBe(canonicalHousehold(V1))
	})

	it("keeps the bytes of a version 2 household", async () => {
		const home = scenarioHome()
		await seedBase(home)
		expect((await setHousehold(home, V2)).code).toBe(0)
		expect(resultOf(await setHousehold(home, V2)).status).toBe("unchanged")
		expect(await exportedHousehold(home)).toBe(canonicalHousehold(V2))
	})

	it("prints the new fields in the human output of scenario show", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await setHousehold(home, V3)
		const human = await capture(["scenario", "show", "base"], { TRAJ_HOME: home })
		expect(human.code).toBe(0)
		expect(human.out).toContain("gender: woman")
		expect(human.out).toContain("work: teacher")
		expect(human.out).toContain("married: true")
		expect(human.out).toContain("amount: 15000.00")
	})

	it("gives the same projection with and without the version 3 fields", async () => {
		const home = await projectionHome()
		await setHousehold(home, V2)
		const plain = await projection(home, ["run", ...baseFlags()])
		expect(plain.code).toBe(0)
		await setHousehold(home, V3)
		const decorated = await projection(home, ["run", ...baseFlags()])
		expect(decorated.code).toBe(0)
		expect(decorated.out).toBe(plain.out)
	})
})
