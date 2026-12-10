import { describe, expect, test } from "bun:test"
import {
	documentTitle,
	ogLocale,
	pageAlternates,
	pageShare,
	SHARE_IMAGE_URL,
	shareImageUrl,
} from "./head-tags"
import { PORTAL_PURPOSE } from "./portal"
import { PORTAL_ORIGIN } from "./site"
import { DOCS_BASE_PATH } from "./tabs"

describe("the share of a Docs Portal page", () => {
	test("a deep page's URL is its absolute address with one trailing slash", () => {
		expect(pageShare("/cli/install", "Install", "Install traj.").url).toBe(
			`${PORTAL_ORIGIN}/cli/install/`,
		)
	})

	test("the landing page's URL is the origin's root", () => {
		expect(pageShare("/", "Trajectonomics Docs", undefined).url).toBe(`${PORTAL_ORIGIN}/`)
	})

	test("a page with no description shares the Portal's own sentence", () => {
		expect(pageShare("/cli/", "CLI", undefined).description).toBe(PORTAL_PURPOSE)
	})

	test("every English page shares the Site's English social image, not a Docs image of its own", () => {
		expect(SHARE_IMAGE_URL).toBe("https://trajectonomics.com/og/en.png")
		expect(pageShare("/cli/", "CLI", "x").image).toBe(SHARE_IMAGE_URL)
	})

	test("a Thai page shares the Site's Thai social image", () => {
		expect(shareImageUrl("th")).toBe("https://trajectonomics.com/og/th.png")
		expect(pageShare("/cli/tax-season-2026-th/", "ประมาณ", "x", "th").image).toBe(
			"https://trajectonomics.com/og/th.png",
		)
	})

	test("a bare title carries the Portal's name after it, and the landing title carries it once", () => {
		expect(documentTitle("Quickstart")).toBe("Quickstart · Trajectonomics Docs")
		expect(documentTitle("Trajectonomics Docs")).toBe("Trajectonomics Docs")
		expect(documentTitle("Quickstart · Trajectonomics Docs")).toBe(
			"Quickstart · Trajectonomics Docs",
		)
		expect(documentTitle("")).toBe("Trajectonomics Docs")
		expect(pageShare("/cli/", "Quickstart", "x").title).toBe("Quickstart · Trajectonomics Docs")
	})

	test("a page's og:locale follows its Language, as the Site's own pages state theirs", () => {
		expect(ogLocale(undefined)).toBe("en_US")
		expect(ogLocale("en")).toBe("en_US")
		expect(ogLocale("th")).toBe("th_TH")
		expect(ogLocale("fr")).toBe("en_US")
		expect(pageShare("/cli/", "CLI", "x", "th").locale).toBe("th_TH")
	})

	test("the tax-season pair names both copies and x-default at the English one, from either side", () => {
		const alternates = [
			{ hreflang: "en", href: `${PORTAL_ORIGIN}/cli/tax-season-2026/` },
			{ hreflang: "th", href: `${PORTAL_ORIGIN}/cli/tax-season-2026-th/` },
			{ hreflang: "x-default", href: `${PORTAL_ORIGIN}/cli/tax-season-2026/` },
		]
		expect(pageAlternates("/cli/tax-season-2026/")).toEqual(alternates)
		expect(pageAlternates("/cli/tax-season-2026-th/")).toEqual(alternates)
		expect(pageAlternates(`${DOCS_BASE_PATH}/cli/tax-season-2026/`)).toEqual(alternates)
		expect(pageShare("/cli/tax-season-2026/", "Estimate", "x").alternateLocale).toBe("th_TH")
		expect(pageShare("/cli/tax-season-2026-th/", "ประมาณ", "x", "th").alternateLocale).toBe("en_US")
	})

	test("a page with no translation twin names no alternates and no alternate locale", () => {
		expect(pageAlternates("/cli/install/")).toEqual([])
		expect(pageShare("/cli/", "CLI", "x").alternateLocale).toBeUndefined()
	})
})
