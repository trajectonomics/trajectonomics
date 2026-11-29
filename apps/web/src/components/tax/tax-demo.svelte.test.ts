import { afterEach, describe, expect, test } from "bun:test"
import { demoSnapshotText } from "../../../scripts/demo-snapshot"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshot as snapshotSchema } from "../../lib/contract"
import { snapshotPeople } from "../../lib/view/item-names"
import { panel } from "./tax-panel.test-support"

const DEMO = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))

afterEach(() => setTestUrl("http://127.0.0.1/"))

// The Demo is generated at build (ADR 0021), so this reads what the CLI states for its taxed plan today.
describe("the Tax page, rendered from the Demo snapshot", () => {
	test("shows the tax year in view, not every year", () => {
		const body = panel(DEMO.reads.projections)
		for (const text of ["From income to taxable income"]) {
			expect(body).toContain(text)
		}
		for (const text of ["Your brackets", "Your top rate", "Lower it with allowances"]) {
			expect(body).not.toContain(text)
		}
		for (const text of [
			"Taxable income by bracket",
			"Income, tax and rates by tax year",
			"Due and owed by tax year",
		]) {
			expect(body).not.toContain(text)
		}
		expect(body).not.toContain("undefined")
		expect(body).not.toContain("NaN")
	})

	test("links to every year on the Plan, keeping the address's other values", () => {
		setTestUrl("http://127.0.0.1/tax/?demo=1&scenario=base&at=2030-06")
		const body = panel(DEMO.reads.projections)
		expect(body).toContain("Tax across every year →")
		expect(body).toContain(
			'href="/projection/?items=tax&amp;demo=1&amp;scenario=base&amp;at=2030-06"',
		)
	})

	test("puts the CLI's notes in an info tooltip", () => {
		const body = panel(DEMO.reads.projections)
		expect(body).toContain("data-info-tip")
		expect(body).toContain('aria-label="About these tax figures"')
		expect(body).toContain("data-cli")
		expect(body).toContain("Tax is applied: Thailand 2026 personal income tax")
		expect(body.indexOf("About these tax figures")).toBeLessThan(
			body.indexOf("Tax is applied: Thailand 2026 personal income tax"),
		)
	})

	test("shows only the non-zero Carry-in line of the As-of year, with no zero Prepaid", () => {
		const body = panel(DEMO.reads.projections)
		expect(body).toContain("Carry-in records")
		expect(body).toContain("income.section40_1")
		expect(body).not.toContain("income.section40_2")
		expect(body).not.toContain(">Prepaid<")
	})

	test("the separate-filing plan switches between two Returns, each named by the household's role", () => {
		const body = panel(
			DEMO.reads.projections,
			"separate",
			snapshotPeople(DEMO, DEMO.params.scenarios),
		)
		expect(body).toContain('name="return"')
		expect(body).toContain(">You<")
		expect(body).toContain(">Your partner<")
		expect(body).toContain("th-2026-pit@me")
		// The headline names the Return on screen; the projection's notes still name both Levies.
		expect(body).not.toContain("th-2026-pit@partner, ")
	})
})
