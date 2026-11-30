import { describe, expect, it } from "bun:test"
import { DEFAULT_LANGUAGE } from "./config"
import { chooseFromPreferences } from "./preferences"

describe("the Language a client's preferences choose", () => {
	it("takes the first supported entry, because the list is in priority order", () => {
		expect(chooseFromPreferences(undefined, ["th-TH"])).toBe("th")
		expect(chooseFromPreferences(undefined, ["en-GB", "th"])).toBe("en")
		expect(chooseFromPreferences(undefined, ["ja-JP", "en-US"])).toBe("en")
		expect(chooseFromPreferences(undefined, ["ja-JP", "th-TH"])).toBe("th")
	})

	it("takes nothing from a preference that names no supported Language", () => {
		expect(chooseFromPreferences(undefined, ["ja-JP"])).toBe(DEFAULT_LANGUAGE)
		expect(chooseFromPreferences(undefined, [])).toBe(DEFAULT_LANGUAGE)
		expect(chooseFromPreferences(undefined, [""])).toBe(DEFAULT_LANGUAGE)
	})

	it("reads the primary subtag in either case and with either separator", () => {
		expect(chooseFromPreferences(undefined, ["TH-Th"])).toBe("th")
		expect(chooseFromPreferences(undefined, ["en_US"])).toBe("en")
		expect(chooseFromPreferences(undefined, ["th-TH-x-private"])).toBe("th")
	})

	it("lets the stored choice win over every preference", () => {
		expect(chooseFromPreferences("en", ["th-TH"])).toBe("en")
		expect(chooseFromPreferences("th", ["en-US"])).toBe("th")
	})

	it("falls back to the default it is given", () => {
		expect(chooseFromPreferences(undefined, ["ja-JP"], "en")).toBe("en")
		expect(chooseFromPreferences(undefined, [], "en")).toBe("en")
	})
})
