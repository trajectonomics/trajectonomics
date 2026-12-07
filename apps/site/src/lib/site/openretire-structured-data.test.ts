import { describe, expect, it } from "bun:test"
import type { Language } from "../language/language"
import { dictionaryFor, localizedUrl } from "../language/languages"
import { syncDictionaryFor } from "../language/sync-dictionary"
import {
	APPLE_TOUCH_ICON_URL,
	CLI_NAME,
	GITHUB_CLI_URL,
	GITHUB_OPENJOT_URL,
	GITHUB_ORG_URL,
	GITHUB_REPO_URL,
	GITHUB_SKILLS_URL,
	LICENCE_URL,
	SITE_BRAND_NAME,
	SITE_ORIGIN,
} from "../site"
import { OPENRETIRE_PATH } from "../site/openretire"
import {
	OPENRETIRE_APPLICATION_NAME,
	type OpenRetireStructuredData,
	openRetireStructuredData,
	openRetireStructuredDataJson,
} from "./openretire-structured-data"
import { serializeStructuredData } from "./structured-data"
import { syncStructuredData } from "./sync-structured-data"

/** The Organization node, the publisher the application and the FAQ point at. */
function organization(language: Language) {
	const node = openRetireStructuredData(language)["@graph"][0]
	if (node === undefined) throw new Error("the block names no Organization")
	return node
}

/** The FAQPage node, the questions the OpenRetire page's FAQ shows. */
function faq(language: Language) {
	const node = openRetireStructuredData(language)["@graph"][2]
	if (node === undefined) throw new Error("the block names no FAQPage")
	return node
}

/** The SoftwareApplication node, OpenRetire itself. */
function openRetire(language: Language) {
	const node = openRetireStructuredData(language)["@graph"][1]
	if (node === undefined) throw new Error("the block names no SoftwareApplication")
	return node
}

describe("the Structured data the OpenRetire page carries", () => {
	it("names the Organization, OpenRetire and the FAQ in one graph", () => {
		const block = openRetireStructuredData("en")
		expect(block["@context"]).toBe("https://schema.org")
		expect(block["@graph"].map((node) => node["@type"])).toEqual([
			"Organization",
			"SoftwareApplication",
			"FAQPage",
		])
	})

	it("names no WebSite node, because the site's name is the organisation home's to state", () => {
		for (const language of ["en", "th"] as const) {
			expect(JSON.stringify(openRetireStructuredData(language))).not.toContain('"WebSite"')
		}
	})

	it("states the FAQ's questions and answers as the Dictionary gives them, in each Language", () => {
		for (const language of ["en", "th"] as const) {
			const dictionary = dictionaryFor(language)
			const page = faq(language)
			expect(page["@type"]).toBe("FAQPage")
			expect(page.inLanguage).toBe(language)
			expect(page.mainEntity.map((question) => question.name)).toEqual([...dictionary.faqQuestions])
			expect(page.mainEntity.map((question) => question.acceptedAnswer.text)).toEqual([
				...dictionary.faqAnswers,
			])
			for (const question of page.mainEntity) {
				expect(question["@type"]).toBe("Question")
				expect(question.acceptedAnswer["@type"]).toBe("Answer")
			}
		}
	})

	it("states no markup in any FAQ text, because the page would show the tags as text", () => {
		for (const language of ["en", "th"] as const) {
			const dictionary = dictionaryFor(language)
			for (const text of [...dictionary.faqQuestions, ...dictionary.faqAnswers]) {
				expect(text).not.toMatch(/[<>]/)
			}
		}
	})

	it("publishes the Organization at the Site's one address and points the app at it", () => {
		expect(organization("th").url).toBe(SITE_ORIGIN)
		expect(organization("th").name).toBe(SITE_BRAND_NAME)
		expect(organization("th").logo).toBe(APPLE_TOUCH_ICON_URL)
		expect(organization("th").logo.startsWith(SITE_ORIGIN)).toBe(true)
		expect(organization("en").sameAs).toEqual([
			GITHUB_ORG_URL,
			GITHUB_CLI_URL,
			GITHUB_SKILLS_URL,
			GITHUB_OPENJOT_URL,
		])
		expect(openRetire("en").publisher).toEqual({ "@id": organization("en")["@id"] })
	})

	it("describes OpenRetire as a free application for personal money on all three platforms", () => {
		const node = openRetire("en")
		expect(node.name).toBe(OPENRETIRE_APPLICATION_NAME)
		expect(node.applicationCategory).toBe("FinanceApplication")
		expect(node.operatingSystem).toBe("macOS, Linux, Windows")
		expect(node.isAccessibleForFree).toBe(true)
		expect(node.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "USD" })
	})

	it("gives the Sync page its own description on the SoftwareApplication node, not the page's", () => {
		for (const language of ["en", "th"] as const) {
			const app = syncStructuredData(language)["@graph"][2]
			expect(app.name).toBe(CLI_NAME)
			expect(app.description).toBe(syncDictionaryFor(language).description)
		}
	})

	it("gives OpenRetire the page's own URL, Language and summary, and the repository it is built in", () => {
		expect(openRetire("th").url).toBe(localizedUrl("th", OPENRETIRE_PATH))
		expect(openRetire("th").inLanguage).toBe("th")
		expect(openRetire("th").description).toBe(dictionaryFor("th").description)
		expect(openRetire("en").codeRepository).toBe(GITHUB_REPO_URL)
		expect(openRetire("en").license).toBe(LICENCE_URL)
	})

	it("states no claim the page cannot support, such as a rating or a review", () => {
		const written = openRetireStructuredDataJson("en")
		expect(written).not.toMatch(/aggregateRating|\breview\b|SearchAction/)
	})

	it("hands the block out frozen, so a caller cannot edit what the page states", () => {
		const block = openRetireStructuredData("en")
		expect(Object.isFrozen(block)).toBe(true)
		expect(Object.isFrozen(block["@graph"])).toBe(true)
		for (const node of block["@graph"]) expect(Object.isFrozen(node)).toBe(true)
		expect(Object.isFrozen(organization("en").sameAs)).toBe(true)
		expect(Object.isFrozen(openRetire("en").offers)).toBe(true)
	})

	it("serializes to text a JSON parser reads back as the same block", () => {
		expect(JSON.parse(openRetireStructuredDataJson("th"))).toEqual(openRetireStructuredData("th"))
	})

	it("escapes every `<`, so no text a page carries can close the script element", () => {
		const hostile: OpenRetireStructuredData = {
			"@context": "https://schema.org",
			"@graph": [
				organization("en"),
				{ ...openRetire("en"), description: "a </script> inside a description" },
				faq("en"),
			],
		}
		const written = serializeStructuredData(hostile)
		expect(written).not.toContain("</script>")
		expect(JSON.parse(written)["@graph"][1].description).toBe("a </script> inside a description")
	})
})
