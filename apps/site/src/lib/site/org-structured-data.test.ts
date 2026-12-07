import { describe, expect, it } from "bun:test"
import { CLEAN_URL, localizedUrl } from "../language/languages"
import {
	APPLE_TOUCH_ICON_URL,
	GITHUB_CLI_URL,
	GITHUB_OPENJOT_URL,
	GITHUB_ORG_URL,
	GITHUB_SKILLS_URL,
	SITE_BRAND_NAME,
	SITE_ORIGIN,
} from "../site"
import { orgStructuredData, orgStructuredDataJson } from "./org-structured-data"

describe("the Structured data the organisation home carries", () => {
	it("names the Site and the Organization, and no product node", () => {
		const block = orgStructuredData("en")
		expect(block["@context"]).toBe("https://schema.org")
		expect(block["@graph"].map((node) => node["@type"])).toEqual(["WebSite", "Organization"])
	})

	it("publishes the Site at the one address, under the brand's name, in the page's Language", () => {
		for (const language of ["en", "th"] as const) {
			const [site] = orgStructuredData(language)["@graph"]
			expect(site.url).toBe(localizedUrl(language, CLEAN_URL))
			expect(site["@id"]).toBe(`${localizedUrl(language, CLEAN_URL)}#website`)
			expect(site.name).toBe(SITE_BRAND_NAME)
			expect(site.inLanguage).toBe(language)
		}
	})

	it("publishes the Organization at the Site's origin and its own id", () => {
		const [site, node] = orgStructuredData("en")["@graph"]
		expect(site.publisher).toEqual({ "@id": node["@id"] })
		expect(node.url).toBe(SITE_ORIGIN)
		expect(node["@id"]).toBe(`${SITE_ORIGIN}/#organization`)
		expect(node.logo).toBe(APPLE_TOUCH_ICON_URL)
		expect(node.sameAs).toEqual([
			GITHUB_ORG_URL,
			GITHUB_CLI_URL,
			GITHUB_SKILLS_URL,
			GITHUB_OPENJOT_URL,
		])
	})

	it("hands the block out frozen and serializes to the same JSON", () => {
		const block = orgStructuredData("th")
		expect(Object.isFrozen(block)).toBe(true)
		expect(Object.isFrozen(block["@graph"])).toBe(true)
		for (const node of block["@graph"]) expect(Object.isFrozen(node)).toBe(true)
		expect(JSON.parse(orgStructuredDataJson("th"))).toEqual(block)
	})
})
