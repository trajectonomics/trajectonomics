import { describe, expect, it } from "bun:test"
import { SITE_ORIGIN } from "../site"
import { type Language, ROOT_LANGUAGE } from "./language"
import {
	ABSOLUTE_CLEAN_URL,
	CLEAN_URL,
	dictionaryFor,
	LANGUAGES,
	languageChoiceLink,
	languageEntry,
	languageHomeFile,
	languageHomePath,
	localizedPath,
	otherLanguages,
	pageAlternates,
	spokenLanguage,
} from "./languages"

/** The code of the error `run` throws, or what it did instead. */
function codeOf(run: () => unknown): string {
	try {
		run()
	} catch (error) {
		return (error as { readonly code?: string }).code ?? "no code"
	}
	return "no error"
}

describe("the Languages the Site speaks", () => {
	it("gives every Language exactly one entry, with its own code", () => {
		const codes = LANGUAGES.map((entry) => entry.language)
		expect(new Set(codes).size).toBe(codes.length)
	})

	it("gives each Language a territory-qualified og:locale", () => {
		for (const entry of LANGUAGES) {
			expect(entry.locale).toMatch(/^[a-z]{2}_[A-Z]{2}$/)
		}
	})

	it("names a Language the Site speaks as the root language", () => {
		expect(languageEntry(ROOT_LANGUAGE).language).toBe(ROOT_LANGUAGE)
	})

	it("builds English at the assets root", () => {
		expect(ROOT_LANGUAGE).toBe("en")
	})

	it("gives each Language a home at its own build path, and the root language the address", () => {
		expect(languageHomePath(ROOT_LANGUAGE)).toBe(CLEAN_URL)
		expect(languageHomeFile(ROOT_LANGUAGE)).toBe("index.html")
		for (const entry of LANGUAGES.filter((other) => other.language !== ROOT_LANGUAGE)) {
			expect(languageHomePath(entry.language)).toBe(`/${entry.buildPath}/`)
			expect(languageHomeFile(entry.language)).toBe(`${entry.buildPath}/index.html`)
		}
	})

	it("states the Site's one address for every Language", () => {
		expect(CLEAN_URL).toBe("/")
		expect(ABSOLUTE_CLEAN_URL).toBe(`${SITE_ORIGIN}/`)
	})

	it("gives every Language a Language choice link that goes to the page in that Language", () => {
		for (const entry of LANGUAGES) {
			expect(languageChoiceLink(entry.language)).toBe(
				`${localizedPath(entry.language, "/")}?lang=${entry.language}`,
			)
		}
	})

	it("localizes a page's English address under the Language's build path only", () => {
		expect(localizedPath("en", "/openjot/")).toBe("/openjot/")
		expect(localizedPath("th", "/openjot/")).toBe("/th/openjot/")
		expect(localizedPath("th", "/")).toBe("/th/")
	})

	it("names every copy of a page and x-default at the English one", () => {
		expect(pageAlternates("/openjot/")).toEqual([
			{ hreflang: "th", href: "https://trajectonomics.com/th/openjot/" },
			{ hreflang: "en", href: "https://trajectonomics.com/openjot/" },
			{ hreflang: "x-default", href: "https://trajectonomics.com/openjot/" },
		])
	})

	it("names only a Language the Site speaks from a code", () => {
		expect(spokenLanguage("th")).toBe("th")
		expect(spokenLanguage(" TH ")).toBe("th")
		expect(spokenLanguage("zz")).toBeUndefined()
		expect(spokenLanguage(null)).toBeUndefined()
		expect(spokenLanguage("")).toBeUndefined()
	})

	it("lists every other Language for the switcher, and not the page's own", () => {
		for (const entry of LANGUAGES) {
			const others = otherLanguages(entry.language).map((other) => other.language)
			const expected = LANGUAGES.map((other) => other.language).filter(
				(code) => code !== entry.language,
			)
			expect(others).toEqual(expected)
		}
	})

	it("rejects a Language the Site does not speak, with a code", () => {
		expect(codeOf(() => languageEntry("xx" as Language))).toBe("LANGUAGE_UNKNOWN")
	})

	it("names each Language in its own Dictionary", () => {
		expect(dictionaryFor("th").languageName).toBe("ไทย")
		expect(dictionaryFor("en").languageName).toBe("English")
	})
})
