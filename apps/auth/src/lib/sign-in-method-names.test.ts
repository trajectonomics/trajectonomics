import { describe, expect, it } from "bun:test"
import { signInMethodName } from "./sign-in-method-names"

const PASSWORD = "Email and password"

describe("a sign-in method's name", () => {
	it("names Google and GitHub as a person writes them", () => {
		expect(signInMethodName("google", PASSWORD)).toBe("Google")
		expect(signInMethodName("github", PASSWORD)).toBe("GitHub")
	})

	it("calls every LINE channel LINE", () => {
		expect(signInMethodName("line-th", PASSWORD)).toBe("LINE")
		expect(signInMethodName("line-jp", PASSWORD)).toBe("LINE")
	})

	it("calls the password account the dictionary's words", () => {
		expect(signInMethodName("credential", PASSWORD)).toBe(PASSWORD)
	})

	it("keeps the raw id of a provider the page does not know", () => {
		expect(signInMethodName("apple", PASSWORD)).toBe("apple")
	})
})
