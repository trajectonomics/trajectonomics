import { describe, expect, it } from "bun:test"
import type { Language } from "../language/language"
import {
	ABSOLUTE_CLEAN_URL,
	CLEAN_URL,
	dictionaryFor,
	LANGUAGES,
	localizedUrl,
} from "../language/languages"
import { orgDictionaryFor } from "../language/org-dictionary"
import {
	openRetireStructuredData,
	openRetireStructuredDataJson,
} from "../site/openretire-structured-data"
import { orgStructuredDataJson } from "../site/org-structured-data"
import type { BuiltFile } from "./built-files"
import { checkStructuredData } from "./structured-data"
import { checkStructuredDataClaims } from "./structured-data-claims"
import { heroCodes, heroHome } from "./testing/hero"
import { codes, edited, entryAt, home } from "./testing/homes"

const HOME = entryAt(0).language

/** The pattern of the page's one block, so a test can replace its text or drop it. */
const BLOCK = /<script type="application\/ld\+json">[\s\S]*?<\/script>/

/** The distinct codes a build reports, so a test names the condition and not how many paths broke it. */
function conditions(files: readonly BuiltFile[]): readonly string[] {
	return [...new Set(checkStructuredData(files).map((failure) => failure.code))]
}

/** The claim codes a build reports, distinct, as the claims rule reports them. */
function claimConditions(files: readonly BuiltFile[]): readonly string[] {
	return [...new Set(checkStructuredDataClaims(files).map((failure) => failure.code))]
}

/** The block of one Language's organisation home as a page writes it. */
function homeBlockOf(language: Language): string {
	return `<script type="application/ld+json">${orgStructuredDataJson(language)}</script>`
}

/** The block of one Language's OpenRetire page as a page writes it. */
function openRetireBlockOf(language: Language): string {
	return `<script type="application/ld+json">${openRetireStructuredDataJson(language)}</script>`
}

describe("the Structured data of a Language home", () => {
	it("passes a home whose one block names the Site and the Organization", () => {
		expect(codes(checkStructuredData)).toEqual([])
	})

	it("fails a home that carries no block at all", () => {
		expect(codes(checkStructuredData, edited(HOME, BLOCK, ""))).toEqual(["JSON_LD_MISSING"])
	})

	it("fails a home that carries a second block", () => {
		const extra = '<script type="application/ld+json">{"@context":"https://schema.org"}</script>'
		expect(codes(checkStructuredData, edited(HOME, /<head>/, `<head>${extra}`))).toEqual([
			"JSON_LD_DUPLICATE",
		])
	})

	it("fails a block that is not JSON, so no parser reads it", () => {
		const broken = '<script type="application/ld+json">{ "@context": }</script>'
		expect(codes(checkStructuredData, edited(HOME, BLOCK, broken))).toEqual(["JSON_LD_INVALID"])
	})

	it("fails a home whose block names no Organization", () => {
		const empty = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[]}</script>`
		expect(conditions([edited(HOME, BLOCK, empty)])).toEqual(["JSON_LD_WRONG"])
	})

	it("names the page whose block differs, so the failure points at the home", () => {
		const block = JSON.parse(orgStructuredDataJson("en")) as {
			"@graph": { name: string }[]
		}
		const node = block["@graph"][0]
		if (node === undefined) throw new Error("the block names no site")
		node.name = "Someone else"
		const other = `<script type="application/ld+json">${JSON.stringify(block)}</script>`
		const [failure] = checkStructuredData([edited("en", BLOCK, other)])
		expect(failure?.message).toContain("Someone else")
		expect(failure?.path).toBe("/")
	})

	it("states the Site at the one address, under the brand's name, in each Language", () => {
		for (const language of LANGUAGES) {
			const block = JSON.parse(orgStructuredDataJson(language.language))
			expect(block["@graph"][0].url).toBe(localizedUrl(language.language, CLEAN_URL))
			expect(block["@graph"][0].name).toBe("Trajectonomics")
			expect(block["@graph"][0].inLanguage).toBe(language.language)
		}
	})
})

describe("the Structured data of an OpenRetire page", () => {
	it("names its Organization, OpenRetire and the FAQ, and no WebSite node", () => {
		const block = openRetireStructuredData("en")
		expect(block["@graph"].map((node) => node["@type"])).toEqual([
			"Organization",
			"SoftwareApplication",
			"FAQPage",
		])
		expect(JSON.stringify(block)).not.toContain('"WebSite"')
		expect((block["@graph"][1] as { name?: string }).name).toBe("OpenRetire")
	})

	it("passes an OpenRetire page whose block is the product's own", () => {
		expect(heroCodes(checkStructuredData)).toEqual([])
	})

	it("fails an OpenRetire page whose block is the organisation home's", () => {
		const page = heroHome("en")
		const content = page.content.replace(BLOCK, homeBlockOf("en"))
		expect(heroCodes(checkStructuredData, { path: page.path, content })).toContain("JSON_LD_WRONG")
	})

	it("states the page's own Dictionary summary, not the home's", () => {
		const block = openRetireStructuredData(HOME)
		expect((block["@graph"][1] as { description: string }).description).toBe(
			dictionaryFor(HOME).description,
		)
		expect((block["@graph"][1] as { description: string }).description).not.toBe(
			orgDictionaryFor(HOME).description,
		)
	})

	it("does not state the organisation home's address as traj's", () => {
		const block = openRetireStructuredData("en")
		expect(JSON.stringify(block)).not.toContain(`"url":"${ABSOLUTE_CLEAN_URL}"`)
	})
})

describe("the claims an OpenRetire page's Structured data may state", () => {
	it("passes a page whose block claims no rating and no review", () => {
		expect(claimConditions([heroHome("en")])).toEqual([])
	})

	for (const claim of ["aggregateRating", "reviewRating"]) {
		it(`fails a block that claims a ${claim}, which no fact on the page supports`, () => {
			const claimed = openRetireBlockOf(HOME).replace(
				'"@type":"SoftwareApplication"',
				`"${claim}":{"@type":"AggregateRating","ratingValue":"5","reviewCount":"1"},"@type":"SoftwareApplication"`,
			)
			const page = heroHome(HOME)
			expect(
				claimConditions([{ path: page.path, content: page.content.replace(BLOCK, claimed) }]),
			).toEqual(["JSON_LD_CLAIM_PRESENT"])
		})
	}

	it("fails a block that nests a review inside another node", () => {
		const claimed = openRetireBlockOf(HOME).replace(
			'"sameAs"',
			'"review":{"@type":"Review","reviewBody":"great"},"sameAs"',
		)
		const page = heroHome(HOME)
		expect(
			claimConditions([{ path: page.path, content: page.content.replace(BLOCK, claimed) }]),
		).toEqual(["JSON_LD_CLAIM_PRESENT"])
	})
})

describe("the organisation home's block", () => {
	it("is the one block each home writes", () => {
		for (const { language } of LANGUAGES) {
			expect(home(language).content).toContain(orgStructuredDataJson(language))
		}
	})
})
