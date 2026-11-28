import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import WithdrawalsFocus from "./WithdrawalsFocus.svelte"

const READ = DEMO.reads.projections["base"]
const CHANCE = DEMO.reads.chance["base"]
if (READ === undefined) throw new Error("the Demo has a projection for base")

describe("WithdrawalsFocus", () => {
	test("labels the section with the first year's amount and its share, and marks the percent", () => {
		const { body } = render(WithdrawalsFocus, {
			props: { read: READ, chance: CHANCE, terms: "both", plan: "base", month: "2026-10" },
		})
		expect(body).toContain(
			"What could you spend in retirement? 862k THB. From Jun 2050, 3.99% of your savings.",
		)
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("862k")
		expect(body).toContain("Jun 2050")
		expect(body).toContain("3.99% of savings")
		expect(body).not.toContain("data-primary-action")
	})

	test("marks the picked year's column and writes its month at that column's foot", () => {
		const { body } = render(WithdrawalsFocus, {
			props: { read: READ, chance: CHANCE, terms: "both", plan: "base", month: "2051-06" },
		})
		expect(body.match(/data-active-rule-year=/g) ?? []).toHaveLength(1)
		const active = body.match(/<span[^>]*data-active-rule-year="1"[^>]*>/)?.[0] ?? ""
		expect(active, "the second column carries the accent").toContain("bg-accent")
		expect(body).toContain('data-rule-year-tick="1"')
		expect(body).not.toContain('data-rule-year-tick="0"')
	})

	test("masks the amount with Hide amounts on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = render(WithdrawalsFocus, {
				props: { read: READ, chance: CHANCE, terms: "both", plan: "base", month: "2026-10" },
			}).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(
			"What could you spend in retirement? The amount is hidden. From Jun 2050, 3.99% of your savings.",
		)
		expect(body).toContain("•••••")
		expect(body).not.toContain("862k")
	})
})
