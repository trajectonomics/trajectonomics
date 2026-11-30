// `scenario show` states each person's life end (cli ADR-0048 amendment, #1092).
import { describe, expect, it } from "bun:test"
import { HOUSEHOLD, seedBase, setHousehold, shown } from "./scenario-household-support"
import { resultOf, scenarioHome } from "./scenario-test-support"
import { capture } from "./test-support"

describe("scenario show states each person's life end", () => {
	it("lists every person in household order, at the date their life expectancy states", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await setHousehold(home, HOUSEHOLD)
		const row = await shown(home)
		expect(row.household?.["lifeEnds"]).toEqual([
			{ person: "me", on: "2080-06-30" },
			{ person: "partner", on: "2082-02-28" },
		])
	})

	it("states a life end outside 0001-9998 as null, in the JSON and in the human line", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await setHousehold(home, {
			schemaVersion: 1,
			people: [{ id: "me", role: "holder", born: "1990-06", lifeExpectancy: 9000 }],
			anchors: [],
		})
		const row = await shown(home)
		expect(row.household?.["lifeEnds"]).toEqual([{ person: "me", on: null }])
		const res = await capture(["scenario", "show", "base"], { TRAJ_HOME: home })
		expect(res.code).toBe(0)
		expect(res.out).toContain("me: life end falls outside 0001-9998")
	})

	it("states no household, and so no life end, for a plan without one", async () => {
		const home = scenarioHome()
		await seedBase(home)
		const row = await shown(home)
		expect(row.household).toBeNull()
	})

	it("accepts the shown household back and stores no life end", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await setHousehold(home, HOUSEHOLD)
		const written = await setHousehold(home, (await shown(home)).household)
		expect(written.code).toBe(0)
		expect(resultOf(written)).toMatchObject({ status: "unchanged" })
		expect(resultOf(written).scenario.household).toEqual(HOUSEHOLD)
	})

	it("prints one line per person in the human form, after the body", async () => {
		const home = scenarioHome()
		await seedBase(home)
		await setHousehold(home, HOUSEHOLD)
		const res = await capture(["scenario", "show", "base"], { TRAJ_HOME: home })
		expect(res.code).toBe(0)
		expect(res.out).toContain("me: plan to 2080-06-30")
		expect(res.out).toContain("partner: plan to 2082-02-28")
		expect(res.out).not.toContain("lifeEnds")
	})
})
