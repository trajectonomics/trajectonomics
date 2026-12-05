import { describe, expect, it } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import {
	brandFontSubsets,
	brandStylesheets,
	brandTypefaceExportPaths,
	brandTypefaceFontFamily,
	brandTypefaceStylesheet,
	brandTypefaceStylesheetExportPath,
	brandTypefaceSubsets,
	latinUnicodeRange,
	thaiFontFamily,
	thaiStylesheet,
	thaiStylesheetExportPath,
	thaiUnicodeRange,
} from "./brand-typeface"

/** The checked-in stylesheet the Thai-only stylesheet is generated from. */
const BRAND_CSS = join(
	import.meta.dir,
	"..",
	"brands",
	"trajectonomics",
	"assets",
	"fonts",
	"brand.css",
)

describe("Brand Typeface data", () => {
	it("ships the stylesheets and every woff2 subset as package exports", () => {
		expect([...brandTypefaceExportPaths].sort()).toEqual(
			[
				"./fonts/inter.css",
				"./fonts/thai.css",
				"./fonts/brand.css",
				"./fonts/inter-latin-wght.woff2",
				"./fonts/inter-latin-ext-wght.woff2",
				"./fonts/aleo-latin-300.woff2",
				"./fonts/aleo-latin-400.woff2",
				"./fonts/azeret-mono-latin-500.woff2",
				"./fonts/ibm-plex-sans-thai-400.woff2",
				"./fonts/ibm-plex-sans-thai-500.woff2",
				"./fonts/ibm-plex-sans-thai-600.woff2",
			].sort(),
		)
		expect(brandTypefaceStylesheetExportPath).toBe("./fonts/inter.css")
		expect(thaiStylesheetExportPath).toBe("./fonts/thai.css")
	})

	it("declares every subset once, with its own export path and source file", () => {
		const subsets = [...brandTypefaceSubsets, ...brandFontSubsets]
		expect(new Set(subsets.map((subset) => subset.exportPath)).size).toBe(subsets.length)
		for (const subset of subsets) {
			expect(subset.exportPath).toBe(`./fonts/${subset.sourceName}`)
		}
	})

	it("pins each Inter subset's unicode-range verbatim from the source package's stylesheet", () => {
		expect(brandTypefaceSubsets.map((subset) => subset.unicodeRange)).toEqual([
			"U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
			"U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
		])
	})

	it("ships the Aleo, Azeret Mono and IBM Plex Sans Thai subsets the brand stylesheet declares", () => {
		expect(
			brandFontSubsets.map((subset) => ({
				exportPath: subset.exportPath,
				fontFamily: subset.fontFamily,
				fontWeight: subset.fontWeight,
				unicodeRange: subset.unicodeRange,
			})),
		).toEqual([
			{
				exportPath: "./fonts/aleo-latin-300.woff2",
				fontFamily: "Aleo",
				fontWeight: 300,
				unicodeRange: latinUnicodeRange,
			},
			{
				exportPath: "./fonts/aleo-latin-400.woff2",
				fontFamily: "Aleo",
				fontWeight: 400,
				unicodeRange: latinUnicodeRange,
			},
			{
				exportPath: "./fonts/azeret-mono-latin-500.woff2",
				fontFamily: "Azeret Mono",
				fontWeight: 500,
				unicodeRange: latinUnicodeRange,
			},
			{
				exportPath: "./fonts/ibm-plex-sans-thai-400.woff2",
				fontFamily: "IBM Plex Sans Thai",
				fontWeight: 400,
				unicodeRange: thaiUnicodeRange,
			},
			{
				exportPath: "./fonts/ibm-plex-sans-thai-500.woff2",
				fontFamily: "IBM Plex Sans Thai",
				fontWeight: 500,
				unicodeRange: thaiUnicodeRange,
			},
			{
				exportPath: "./fonts/ibm-plex-sans-thai-600.woff2",
				fontFamily: "IBM Plex Sans Thai",
				fontWeight: 600,
				unicodeRange: thaiUnicodeRange,
			},
		])
	})

	it("ships the brand stylesheet as a checked-in file copied to dist unchanged", () => {
		expect(brandStylesheets.map((stylesheet) => stylesheet.exportPath)).toEqual([
			"./fonts/brand.css",
		])
		for (const stylesheet of brandStylesheets) {
			expect(stylesheet.exportPath).toBe(`./fonts/${stylesheet.sourceName}`)
		}
	})
})

describe("Brand Typeface stylesheet", () => {
	it("declares one @font-face per subset under the Inter Variable family", () => {
		const css = brandTypefaceStylesheet()
		const faces = css.match(/@font-face \{/g) ?? []

		expect(faces).toHaveLength(brandTypefaceSubsets.length)
		for (const subset of brandTypefaceSubsets) {
			expect(css).toContain(`font-family: "${brandTypefaceFontFamily}";`)
			expect(css).toContain(`src: url("./${subset.sourceName}") format("woff2-variations");`)
			expect(css).toContain(`unicode-range: ${subset.unicodeRange};`)
		}
	})

	it("gives every face font-display swap and the full variable weight range", () => {
		const css = brandTypefaceStylesheet()
		const faces = css.split("@font-face {").slice(1)

		for (const face of faces) {
			expect(face).toContain("font-style: normal;")
			expect(face).toContain("font-display: swap;")
			expect(face).toContain("font-weight: 100 900;")
		}
	})

	it("declares @font-face only, so it sets no property on any element", () => {
		const css = brandTypefaceStylesheet()
		const withoutFaces = css.replace(/@font-face \{[^}]*\}/g, "").trim()

		expect(withoutFaces).toBe("")
	})

	it("references exactly the woff2 files the package ships", () => {
		const css = brandTypefaceStylesheet()
		const referenced = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map((match) => match[1] ?? "")

		expect([...referenced].sort()).toEqual(
			brandTypefaceSubsets.map((subset) => subset.sourceName).sort(),
		)
	})
})

describe("Thai-only stylesheet", () => {
	it("keeps exactly the three IBM Plex Sans Thai faces of brand.css", async () => {
		const css = thaiStylesheet(await readFile(BRAND_CSS, "utf8"))
		const faces = css.split("@font-face").slice(1)

		expect(faces).toHaveLength(3)
		expect(faces.map((face) => /font-weight: ([^;]+);/.exec(face)?.[1])).toEqual([
			"400",
			"500",
			"600",
		])
		for (const face of faces) {
			expect(face).toContain(`font-family: "${thaiFontFamily}";`)
			expect(face).toContain("size-adjust: 102%;")
			expect(face).toContain(`unicode-range: ${thaiUnicodeRange};`)
		}
		for (const family of ["Inter Variable", "Aleo", "Azeret"]) {
			expect(css).not.toContain(family)
		}
	})

	it("throws on a stylesheet with no Thai face", () => {
		expect(() => thaiStylesheet('@font-face { font-family: "Inter Variable"; }')).toThrow(
			'declares no "IBM Plex Sans Thai" @font-face',
		)
	})
})
