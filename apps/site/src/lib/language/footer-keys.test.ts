import { describe, expect, it } from "bun:test"
import { LANGUAGES } from "./languages"

describe("the Dictionary keys the footer no longer has", () => {
	it("retires the product footer's keys, because every page ends with the organisation footer (ADR 0052)", () => {
		const retired = [
			"factLabels",
			"factTexts",
			"footerDisclaimer",
			"footerProductLabel",
			"footerSourceLabel",
			"footerHelpLabel",
			"footerPrivacyLink",
			"footerIssues",
		] as const
		for (const { language, dictionary } of LANGUAGES) {
			for (const key of retired) {
				expect({ language, key, present: key in dictionary }).toEqual({
					language,
					key,
					present: false,
				})
			}
		}
	})
})
