import { describe, expect, it } from "bun:test"
import { signInPageAttributes } from "./sign-in-page"

describe("signInPageAttributes", () => {
	it("writes a real country code and the LINE state", () => {
		expect(signInPageAttributes("TH", true)).toEqual({
			"data-country": "TH",
			"data-sign-in-line": "on",
		})
		expect(signInPageAttributes("US", false)).toEqual({
			"data-country": "US",
			"data-sign-in-line": "off",
		})
	})

	it("omits an unknown, placeholder or malformed country", () => {
		for (const value of [undefined, null, "", "th", "Th", "XXX", "X", "XX", "T1", 66]) {
			expect(signInPageAttributes(value, true)).toEqual({ "data-sign-in-line": "on" })
		}
	})
})
