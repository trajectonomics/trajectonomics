// `scenario tax --earlier-income` keeps one profile item: `none` stores it, `ask` and a whole write without it drop it.
import { describe, expect, it } from "bun:test"
import { projectionHome } from "./projection/testing"
import { SALARY, shown, tax } from "./scenario-tax-profile-support"
import { errorOf } from "./scenario-test-support"

/** The profile a whole write without the flag keeps today. */
const PLAIN = {
	tax: "th-2026",
	filingStatus: "single",
	children: 0,
	childrenAtHigherRate: 0,
}

describe("scenario tax --earlier-income", () => {
	it("stores none, keeps it through --merge and --from-stored, and removes it with ask", async () => {
		const home = await projectionHome()
		const first = await tax(home, [
			"base",
			"--tax",
			"th-2026",
			"--earlier-income",
			"none",
			...SALARY,
		])
		expect(first.code).toBe(0)
		expect((await shown(home)).tax).toEqual({ ...PLAIN, earlierIncome: "none" })

		const merged = await tax(home, ["base", "--merge", "--children", "1"])
		expect(merged.code).toBe(0)
		expect((await shown(home)).tax).toEqual({ ...PLAIN, children: 1, earlierIncome: "none" })

		const stored = await tax(home, ["base", "--from-stored"])
		expect(stored.code).toBe(0)
		expect((await shown(home)).tax).toEqual({ ...PLAIN, children: 1, earlierIncome: "none" })

		const asked = await tax(home, ["base", "--merge", "--earlier-income", "ask"])
		expect(asked.code).toBe(0)
		expect((await shown(home)).tax).toEqual({ ...PLAIN, children: 1 })
	})

	it("drops it from a whole write that does not state it", async () => {
		const home = await projectionHome()
		await tax(home, ["base", "--tax", "th-2026", "--earlier-income", "none", ...SALARY])
		const whole = await tax(home, ["base", "--tax", "th-2026", ...SALARY])
		expect(whole.code).toBe(0)
		expect((await shown(home)).tax).toEqual(PLAIN)
	})

	it("writes the same bytes as a plan that never stated it, once ask removes it", async () => {
		const asked = await projectionHome()
		await tax(asked, ["base", "--tax", "th-2026", "--earlier-income", "none", ...SALARY])
		await tax(asked, ["base", "--tax", "th-2026", "--earlier-income", "ask", ...SALARY])
		const plain = await projectionHome()
		await tax(plain, ["base", "--tax", "th-2026", ...SALARY])
		expect((await shown(asked)).contentHash).toBe((await shown(plain)).contentHash)
	})

	it("needs --tax like every profile flag", async () => {
		const home = await projectionHome()
		const res = await tax(home, ["base", "--earlier-income", "none"])
		expect(res.code).toBe(2)
		expect(errorOf(res)).toMatchObject({ code: "invalid_input", path: "--earlier-income" })
	})
})
