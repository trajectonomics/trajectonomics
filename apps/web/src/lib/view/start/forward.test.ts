import { describe, expect, test } from "bun:test"
import { ONE_PLAN_MVP } from "../mvp"
import { forwardOf } from "./forward"

describe("the links after the accounts", () => {
	test("offer a first plan and a skip, with Next quiet until there is an account", () => {
		expect(forwardOf(0, false)).toEqual({
			next: { label: "Next: your plan", href: "/plans/new/", primary: false },
			skip: { label: "Skip for now", href: "/" },
		})
		expect(forwardOf(0, true)).toEqual({
			next: { label: "Next: your plan", href: "/plans/new/", primary: true },
			skip: { label: "Skip for now", href: "/" },
		})
	})

	test.skipIf(!ONE_PLAN_MVP)("offer the Overview alone once a plan exists", () => {
		expect(forwardOf(1, true)).toEqual({
			next: { label: "Go to Overview", href: "/", primary: true },
			skip: null,
		})
	})

	test.skipIf(!ONE_PLAN_MVP)("offer the plan while the ledger holds none", () => {
		expect(forwardOf(0, true)).toMatchObject({
			next: { label: "Next: your plan", href: "/plans/new/" },
		})
	})
})
