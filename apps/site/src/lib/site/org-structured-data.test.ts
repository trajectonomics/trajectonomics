import { describe, expect, it } from "bun:test"
import {
	APPLE_TOUCH_ICON_URL,
	GITHUB_CLI_URL,
	GITHUB_ORG_URL,
	GITHUB_SKILLS_URL,
	SITE_ORIGIN,
} from "../site"
import { orgStructuredData, orgStructuredDataJson } from "./org-structured-data"

describe("the Structured data the organisation home carries", () => {
	it("names the Organization and nothing else, because the home sells no product of its own", () => {
		const block = orgStructuredData()
		expect(block["@context"]).toBe("https://schema.org")
		expect(block["@graph"].map((node) => node["@type"])).toEqual(["Organization"])
	})

	it("publishes the Organization at the Site's origin and its own id", () => {
		const [node] = orgStructuredData()["@graph"]
		expect(node.url).toBe(SITE_ORIGIN)
		expect(node["@id"]).toBe(`${SITE_ORIGIN}/#organization`)
		expect(node.logo).toBe(APPLE_TOUCH_ICON_URL)
		expect(node.sameAs).toEqual([GITHUB_ORG_URL, GITHUB_CLI_URL, GITHUB_SKILLS_URL])
	})

	it("hands the block out frozen and serializes to the same JSON", () => {
		const block = orgStructuredData()
		expect(Object.isFrozen(block)).toBe(true)
		expect(Object.isFrozen(block["@graph"])).toBe(true)
		expect(JSON.parse(orgStructuredDataJson())).toEqual(block)
	})
})
