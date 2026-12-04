import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { householdOf, personNames } from "../../lib/view/item-names"
import { DEMO, demoLens, separateCompare } from "../../lib/view/what-if/fixtures.test-support"
import TaxWhatIf from "./TaxWhatIf.svelte"

/** The text of every `<h3>` a body holds, without its markup. */
function headings(body: string): string[] {
	return [...body.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/g)].map((match) =>
		(match[1] ?? "")
			.replace(/<[^>]+>/g, " ")
			.replace(/\s+/g, " ")
			.trim(),
	)
}

describe("the What-if tax panel", () => {
	test("names the Filer in each heading of a separate filing, so no two headings read alike", () => {
		const body = render(TaxWhatIf, {
			props: {
				lens: demoLens(separateCompare(), "separate"),
				people: personNames(householdOf(DEMO, "separate")),
			},
		}).body
		const said = headings(body)
		expect(said.length).toBeGreaterThan(1)
		expect(new Set(said).size).toBe(said.length)
		expect(said.join(" ")).toContain("You")
		expect(said.join(" ")).toContain("Your partner")
	})
})
