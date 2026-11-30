import { describe, expect, it } from "bun:test"
import {
	chooseFromPreferences,
	DEFAULT_LANGUAGE,
	LANGUAGES,
	languageChoiceCookies,
	languageFromCookie,
} from "../../packages/language/src/index"
import { type BootInput, boot, expectedLanguage, indexSource } from "./openjot-boot-harness"
import { click } from "./openjot-click-harness"

/**
 * The OpenJot comparison page is plain JS with no build step, so it cannot import the shared
 * Language rule. This guard runs its boot script and language button against the package, so a
 * change to the rule, the cookie or the Default Language fails here until the page follows.
 */

describe("the comparison page's language boot", () => {
	it("takes the browser's first supported preference, as the shared rule does", () => {
		for (const preferences of [
			["th-TH"],
			["en-GB", "th"],
			["ja-JP", "en-US"],
			["ja-JP", "th-TH"],
			["ja-JP"],
			[],
			[""],
		] as const) {
			const answer = boot({ preferences })
			const expected = chooseFromPreferences(undefined, preferences)
			expect(answer.lang).toBe(expected)
			expect(answer.dataLang).toBe(expected)
		}
	})

	it("falls back to the shared Default Language when nothing chooses", () => {
		const answer = boot()
		expect(answer.lang).toBe(DEFAULT_LANGUAGE)
		expect(answer.dataLang).toBe(DEFAULT_LANGUAGE)
	})

	it("takes navigator.language when navigator.languages is empty", () => {
		expect(boot({ fallback: "th-TH" }).lang).toBe("th")
		expect(boot({ fallback: "en-GB" }).lang).toBe("en")
	})

	it("lets ?lang= win, then the shared cookie, then the old localStorage key", () => {
		expect(boot({ query: "?lang=en", cookie: "traj_lang=th", stored: "th" }).lang).toBe("en")
		expect(boot({ cookie: "traj_lang=th", stored: "en" }).lang).toBe("th")
		expect(boot({ stored: "th", preferences: ["en-US"] }).lang).toBe("th")
	})

	it("reads the last valid traj_lang value, exactly as the shared cookie reader does", () => {
		for (const cookie of [
			"traj_lang=th",
			"traj_lang=TH",
			"traj_lang=en; traj_lang=th",
			"other=x; traj_lang=th",
			"traj_lang=xx; traj_lang=en",
			"traj_lang=th; traj_lang=xx",
			"traj_lang=zz",
			"",
		]) {
			const answer = boot({ cookie, preferences: ["ja-JP"] })
			expect(answer.lang).toBe(languageFromCookie(cookie) ?? DEFAULT_LANGUAGE)
		}
	})

	it("answers every case the shared package answers", () => {
		const cases: readonly BootInput[] = [
			{ query: "?lang=th" },
			{ query: "?lang=TH", preferences: ["en-US"] },
			{ cookie: "traj_lang=en", stored: "th" },
			{ cookie: "traj_lang=xx", stored: "en", preferences: ["th-TH"] },
			{ stored: "zz", preferences: ["en_GB"] },
			{ preferences: ["ja-JP"], fallback: "en-US" },
			{ preferences: [] },
		]
		for (const input of cases) {
			expect(boot(input).lang, JSON.stringify(input)).toBe(expectedLanguage(input))
		}
	})

	it("speaks every Language the shared package speaks", () => {
		for (const language of LANGUAGES) {
			expect(boot({ preferences: [`${language}-XX`] }).lang).toBe(language)
		}
	})

	it("ships the shared Default Language in the page's initial html", () => {
		const html = indexSource.match(/<html lang="([a-z]+)" data-lang="([a-z]+)"/)
		expect(html?.[1]).toBe(DEFAULT_LANGUAGE)
		expect(html?.[2]).toBe(DEFAULT_LANGUAGE)
	})
})

describe("the comparison page's language button", () => {
	it("writes the shared cookie exactly as languageChoiceCookies does", () => {
		for (const hostname of [
			"trajectonomics.com",
			"openjot.trajectonomics.com",
			"blog.trajectonomics.com",
			"127.0.0.1",
			"localhost",
			"trajectonomics.com.evil.example",
		]) {
			for (const language of LANGUAGES) {
				const answer = click(hostname, language)
				expect(answer.cookies).toEqual(languageChoiceCookies(language, hostname))
			}
		}
	})

	it("keeps writing the old localStorage key and paints the choice", () => {
		const answer = click("trajectonomics.com", "th")
		expect(answer.stored).toBe("th")
		expect(answer.lang).toBe("th")
		expect(answer.dataLang).toBe("th")
		const english = click("127.0.0.1", "en")
		expect(english.stored).toBe("en")
		expect(english.lang).toBe("en")
	})

	it("starts in the shared Default Language when no boot script decided", () => {
		expect(click("127.0.0.1", "th").initialLang).toBe(DEFAULT_LANGUAGE)
	})
})
