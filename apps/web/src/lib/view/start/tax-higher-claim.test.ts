// A chosen child count keeps the higher-rate count the stored profile proves, so a count picked above the children
// left never throws away a higher-rate child (#1160).
import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { CHILD } from "../../edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { higherClaim } from "./tax-stored"

/** The couple with the holder's claims stored and these children born in June of each year, none by default. */
function household(claims: Record<string, string>, born: readonly string[] = []) {
	const base = coupleBody()
	return coupleBody({
		people: [
			...base.people.filter((one) => one.role !== "dependent"),
			...born.map((year, index) => ({ ...CHILD, id: `dep-${index + 1}`, born: `${year}-06` })),
		],
		costs: born.length === 0 ? [] : base.costs,
		tax: { ...COUPLE_TAX, returns: [{ person: "me", claims }, COUPLE_TAX.returns[1]!] },
	})
}

describe("the higher-rate count a count above the children left proves", () => {
	test("lowers three stored with two higher to one when two are chosen", () => {
		const body = household({ children: "3", childrenAtHigherRate: "2" })
		expect(higherClaim(body, "me", "2")).toBe("1")
	})

	test("keeps both while four are chosen", () => {
		const body = household({ children: "3", childrenAtHigherRate: "2" })
		expect(higherClaim(body, "me", "4")).toBe("2")
	})

	test("drops two stored with one higher to none when one is chosen", () => {
		const body = household({ children: "2", childrenAtHigherRate: "1" })
		expect(higherClaim(body, "me", "1")).toBe("0")
	})

	test("keeps one stored higher-rate child when the stored count is chosen again", () => {
		const body = household({ children: "2", childrenAtHigherRate: "1" })
		expect(higherClaim(body, "me", "2")).toBe("1")
	})

	test("follows two household children born 2019 with nothing stored", () => {
		expect(higherClaim(household({}, ["2019", "2019"]), "me", "2")).toBe("2")
	})

	test("keeps both stored higher-rate children when three are chosen with one left", () => {
		const body = household({ children: "3", childrenAtHigherRate: "2" }, ["2019"])
		expect(higherClaim(body, "me", "3")).toBe("2")
	})
})
