import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { assumedCard } from "../../lib/view/assumed/card"
import { DOCUMENT, ONE_OF_EACH } from "../../lib/view/assumed/fixtures.test-support"
import { assumedGroups } from "../../lib/view/assumed/groups"
import AssumedCard from "./AssumedCard.svelte"

const view = assumedCard(ONE_OF_EACH, assumedGroups(ONE_OF_EACH, DOCUMENT, ""), "?scenario=base")

describe("Home's card of what a plan assumes", () => {
	test("draws nothing when the plan assumes nothing", () => {
		const { body } = render(AssumedCard, { props: { view: null } })
		expect(body).not.toContain("Make this plan more accurate")
		expect(body).not.toContain("<section")
	})

	test("states the step count, three actions and the rest, as one link to the Plan page", () => {
		const { body } = render(AssumedCard, { props: { view } })
		expect(body).toContain("Make this plan more accurate")
		expect(body).toMatch(/text-lg[^>]*>7</)
		expect(body.match(/<li/g)).toHaveLength(4)
		expect(body).toContain("Set the inflation rate this plan uses")
		expect(body).toContain("Set the growth rate for ")
		expect(body).toContain("Set the interest rate ")
		expect(body).not.toContain("{name}")
		expect(body).toContain("+4 more")
		expect(body).not.toContain("<details")
		expect(body.match(/<a /g)).toHaveLength(1)
		expect(body).toContain('href="/projection/?scenario=base#assumed"')
		expect(body).toContain("focus-visible:after:outline-2")
	})

	test("wears its info state on the section, with no button", () => {
		const { body } = render(AssumedCard, { props: { view } })
		expect(body).toContain("bg-info-soft")
		expect(body).toContain("text-info")
		expect(body).not.toContain("bg-card")
		expect(body).not.toContain("<button")
		expect(body).toMatch(/<span aria-hidden="true"[^>]*>→</)
	})
})
