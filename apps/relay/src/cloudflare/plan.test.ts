import { expect, test } from "bun:test"
import { freePlan, type PlanDetail, resolvedPlan, resolvePlans } from "./plan"

const detail = (covered: boolean): PlanDetail => ({ covered, sizeCap: 1024, lapsedAt: null })

test("a resolved plan answers synchronously from what was read", () => {
	const port = resolvedPlan(new Map([["acc-ana", detail(true)]]))
	expect(port.statusOf("acc-ana", 0)).toEqual({ covered: true, sizeCap: 1024 })
})

test("an account whose plan was not resolved throws: that is a bug in the caller", () => {
	const port = resolvedPlan(new Map([["acc-ana", detail(true)]]))
	expect(() => port.statusOf("acc-ben", 0)).toThrow("the plan of acc-ben was not resolved")
})

test("resolving reads each account once, and keeps every one", async () => {
	const seen: string[] = []
	const source = {
		statusOf: async (accountId: string) => {
			seen.push(accountId)
			return detail(accountId !== "acc-ben")
		},
	}
	const map = await resolvePlans(source, ["acc-ana", "acc-ben", "acc-ana"], 0)
	expect([...map.keys()]).toEqual(["acc-ana", "acc-ben"])
	expect(seen.sort()).toEqual(["acc-ana", "acc-ben"])
	expect(map.get("acc-ben")?.covered).toBe(false)
})

test("the free plan covers every account at the configured cap", async () => {
	const status = await freePlan(268_435_456).statusOf("acc-ana", 0)
	expect(status).toEqual({ covered: true, sizeCap: 268_435_456, lapsedAt: null })
})
