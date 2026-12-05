/**
 * The published Brand Typeface: the Inter woff2 subsets the assets package
 * ships, and the `@font-face` stylesheet generated from them. Pure data, no
 * filesystem access.
 */

/** One woff2 subset of the Brand Typeface. */
export interface BrandTypefaceSubset {
	/** The package subpath a consumer imports, e.g. `./fonts/inter-latin-wght.woff2`. */
	readonly exportPath: string
	/** The file's name in the package's `fonts` directory, where it is vendored. */
	readonly sourceName: string
	/** The subset's `unicode-range`, verbatim from the source package's stylesheet. */
	readonly unicodeRange: string
}

/** The `font-family` name the Brand Typeface's stylesheet declares. */
export const brandTypefaceFontFamily = "Inter Variable"

/** The package subpath of the generated `@font-face` stylesheet. */
export const brandTypefaceStylesheetExportPath = "./fonts/inter.css"

/** The package subpath of the Thai-only `@font-face` stylesheet generated from `brand.css`. */
export const thaiStylesheetExportPath = "./fonts/thai.css"

/** The latin `unicode-range` Google Fonts serves for these families' latin subset. */
export const latinUnicodeRange =
	"U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"

/** The Thai `unicode-range` brand.css declares, so the Thai files load only for Thai text. */
export const thaiUnicodeRange = "U+02D7, U+0303, U+0331, U+0E01-0E5B, U+200C-200D, U+25CC"

/** The Inter woff2 subsets the Brand Typeface ships, latin first. */
export const brandTypefaceSubsets: readonly BrandTypefaceSubset[] = Object.freeze([
	Object.freeze({
		exportPath: "./fonts/inter-latin-wght.woff2",
		sourceName: "inter-latin-wght.woff2",
		unicodeRange:
			"U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
	}),
	Object.freeze({
		exportPath: "./fonts/inter-latin-ext-wght.woff2",
		sourceName: "inter-latin-ext-wght.woff2",
		unicodeRange:
			"U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
	}),
])

/** One woff2 subset of a brand family beyond Inter, vendored in the `fonts` directory. */
export interface BrandFontSubset {
	/** The package subpath a consumer imports, e.g. `./fonts/aleo-latin-300.woff2`. */
	readonly exportPath: string
	/** The file's name in the package's `fonts` directory, where it is vendored. */
	readonly sourceName: string
	/** The `font-family` name `brand.css` declares for this subset. */
	readonly fontFamily: string
	/** The `font-weight` `brand.css` declares for this subset. */
	readonly fontWeight: number
	/** The subset's latin `unicode-range`, as Google Fonts serves it. */
	readonly unicodeRange: string
}

/** The Aleo, Azeret Mono and IBM Plex Sans Thai woff2 subsets the brand stylesheet ships. */
export const brandFontSubsets: readonly BrandFontSubset[] = Object.freeze([
	Object.freeze({
		exportPath: "./fonts/aleo-latin-300.woff2",
		sourceName: "aleo-latin-300.woff2",
		fontFamily: "Aleo",
		fontWeight: 300,
		unicodeRange: latinUnicodeRange,
	}),
	Object.freeze({
		exportPath: "./fonts/aleo-latin-400.woff2",
		sourceName: "aleo-latin-400.woff2",
		fontFamily: "Aleo",
		fontWeight: 400,
		unicodeRange: latinUnicodeRange,
	}),
	Object.freeze({
		exportPath: "./fonts/azeret-mono-latin-500.woff2",
		sourceName: "azeret-mono-latin-500.woff2",
		fontFamily: "Azeret Mono",
		fontWeight: 500,
		unicodeRange: latinUnicodeRange,
	}),
	Object.freeze({
		exportPath: "./fonts/ibm-plex-sans-thai-400.woff2",
		sourceName: "ibm-plex-sans-thai-400.woff2",
		fontFamily: "IBM Plex Sans Thai",
		fontWeight: 400,
		unicodeRange: thaiUnicodeRange,
	}),
	Object.freeze({
		exportPath: "./fonts/ibm-plex-sans-thai-500.woff2",
		sourceName: "ibm-plex-sans-thai-500.woff2",
		fontFamily: "IBM Plex Sans Thai",
		fontWeight: 500,
		unicodeRange: thaiUnicodeRange,
	}),
	Object.freeze({
		exportPath: "./fonts/ibm-plex-sans-thai-600.woff2",
		sourceName: "ibm-plex-sans-thai-600.woff2",
		fontFamily: "IBM Plex Sans Thai",
		fontWeight: 600,
		unicodeRange: thaiUnicodeRange,
	}),
])

/** A stylesheet the package ships as a checked-in file in `fonts`, copied to `dist` unchanged. */
export interface BrandStylesheet {
	/** The package subpath a consumer imports, e.g. `./fonts/brand.css`. */
	readonly exportPath: string
	/** The file's name in the package's `fonts` directory. */
	readonly sourceName: string
}

/** The brand stylesheet: every brand family's faces plus their metric-matched fallbacks. */
export const brandStylesheets: readonly BrandStylesheet[] = Object.freeze([
	Object.freeze({ exportPath: "./fonts/brand.css", sourceName: "brand.css" }),
])

/** The font family the Thai-only stylesheet keeps, as `brand.css` declares it. */
export const thaiFontFamily = "IBM Plex Sans Thai"

/** The comment line every generated Thai-only stylesheet opens with. */
const thaiStylesheetHeader =
	"/* The Thai faces of fonts/brand.css only, for apps that use the system stack for Latin. Generated by the build. */"

/**
 * The `@font-face` blocks of `brand.css` for IBM Plex Sans Thai alone, as a stylesheet of their
 * own, so an app that keeps Latin on the system stack loads no other family's woff2 file.
 */
export function thaiStylesheet(brandCss: string): string {
	const faces = [...brandCss.matchAll(/@font-face\s*\{[^}]*\}/g)]
		.map((match) => match[0])
		.filter((face) => face.includes(`font-family: "${thaiFontFamily}";`))
	if (faces.length === 0) {
		throw new Error(`brand.css declares no "${thaiFontFamily}" @font-face rules.`)
	}
	return `${thaiStylesheetHeader}\n\n${faces.join("\n\n")}\n`
}

/** Every package subpath that serves the Brand Typeface, except `./package.json`. */
export const brandTypefaceExportPaths: readonly string[] = Object.freeze([
	brandTypefaceStylesheetExportPath,
	thaiStylesheetExportPath,
	...brandTypefaceSubsets.map((subset) => subset.exportPath),
	...brandFontSubsets.map((subset) => subset.exportPath),
	...brandStylesheets.map((stylesheet) => stylesheet.exportPath),
])

/** The `@font-face` stylesheet the build writes to `dist/fonts/inter.css`. */
export function brandTypefaceStylesheet(): string {
	const faces = brandTypefaceSubsets.map(
		(subset) => `@font-face {
  font-family: "${brandTypefaceFontFamily}";
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url("./${subset.sourceName}") format("woff2-variations");
  unicode-range: ${subset.unicodeRange};
}`,
	)
	return `${faces.join("\n\n")}\n`
}
