import { describe, expect, it } from "bun:test"
import type { Language } from "../language/language"
import { openJotDictionaryFor } from "../language/openjot-dictionary"
import { openJotStructuredData } from "./openjot-structured-data"

/** The node of one `@type` the block carries, so a test reads what the page's graph states. */
function nodeOf(language: Language, type: string) {
	const node = openJotStructuredData(language)["@graph"].find(
		(candidate) => candidate["@type"] === type,
	)
	if (node === undefined) throw new Error(`the block names no ${type}`)
	return node
}

describe("the Structured data the OpenJot page carries, in each Language", () => {
	it("names the WebSite and the application at the page's URL in its own Language", () => {
		expect(nodeOf("en", "WebSite")).toMatchObject({
			url: "https://trajectonomics.com/openjot/",
			"@id": "https://trajectonomics.com/openjot/#website",
			inLanguage: "en",
		})
		expect(nodeOf("th", "WebSite")).toMatchObject({
			url: "https://trajectonomics.com/th/openjot/",
			"@id": "https://trajectonomics.com/th/openjot/#website",
			inLanguage: "th",
		})
		expect(nodeOf("th", "MobileApplication")).toMatchObject({
			url: "https://trajectonomics.com/th/openjot/",
		})
	})

	it("states no FAQPage, because the page shows no FAQ (ADR 0030, ADR 0049)", () => {
		for (const language of ["en", "th"] as const) {
			expect(openJotStructuredData(language)["@graph"].map((node) => node["@type"])).toEqual([
				"WebSite",
				"Organization",
				"MobileApplication",
			])
		}
	})

	it("states where the app downloads and the screenshot the page shows, in both Languages", () => {
		for (const language of ["en", "th"] as const) {
			expect(nodeOf(language, "MobileApplication")).toMatchObject({
				downloadUrl: "https://trajectonomics.com/openjot/download",
				screenshot: "https://trajectonomics.com/openjot/home.webp",
			})
		}
	})

	it("names the app's sub-category and its verified source as sameAs, in both Languages", () => {
		for (const language of ["en", "th"] as const) {
			expect(nodeOf(language, "MobileApplication")).toMatchObject({
				applicationCategory: "FinanceApplication",
				applicationSubCategory: "Personal Finance, Budgeting & Wealth Tracking",
				sameAs: ["https://github.com/trajectonomics/trajectonomics/tree/main/apps/openjot"],
			})
		}
	})

	it("lists the app's features in the Language the page is read in", () => {
		for (const language of ["en", "th"] as const) {
			const application = nodeOf(language, "MobileApplication")
			expect(application).toHaveProperty("featureList")
			expect(application).toMatchObject({
				featureList: [
					...openJotDictionaryFor(language).featureTitles,
					...openJotDictionaryFor(language).capabilityTitles,
				],
			})
		}
		expect(nodeOf("en", "MobileApplication")).not.toEqual(nodeOf("th", "MobileApplication"))
	})
})
