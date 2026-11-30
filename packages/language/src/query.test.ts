import { describe, expect, it } from "bun:test"
import { LANGUAGE_CHOICE_PARAM, languageChoiceLink, languageQueryOf } from "./query"

describe("the Language a raw query string carries", () => {
	it("removes the parameter first, in the middle, last or alone, keeping the rest byte for byte", () => {
		expect(languageQueryOf("?lang=th&a=1&b=2")).toEqual({
			present: true,
			choice: "th",
			search: "?a=1&b=2",
		})
		expect(languageQueryOf("?a=1&lang=th&b=2")).toEqual({
			present: true,
			choice: "th",
			search: "?a=1&b=2",
		})
		expect(languageQueryOf("?a=1&b=2&lang=th")).toEqual({
			present: true,
			choice: "th",
			search: "?a=1&b=2",
		})
		expect(languageQueryOf("?lang=th")).toEqual({ present: true, choice: "th", search: "" })
	})

	it("keeps a signed OAuth query exactly as it arrived", () => {
		const search = "?client_id=a&sig=x%3D&scope=openid%20email&state=s%2Bt"
		expect(languageQueryOf(`${search}&lang=th`)).toEqual({
			present: true,
			choice: "th",
			search,
		})
		expect(languageQueryOf(`?lang=th&${search.slice(1)}`)).toEqual({
			present: true,
			choice: "th",
			search,
		})
	})

	it("keeps `%20` and `+` as the bytes that arrived", () => {
		expect(languageQueryOf("?q=a%20b&x=1+2&lang=en").search).toBe("?q=a%20b&x=1+2")
	})

	it("keeps a repeated key every time it appears", () => {
		expect(languageQueryOf("?a=1&a=2&lang=th").search).toBe("?a=1&a=2")
	})

	it("removes every lang, and the last one names the choice", () => {
		expect(languageQueryOf("?lang=th&a=1&lang=en")).toEqual({
			present: true,
			choice: "en",
			search: "?a=1",
		})
	})

	it("stores nothing for a lang that names no Language, and still removes it", () => {
		expect(languageQueryOf("?a=1&lang=zz")).toEqual({
			present: true,
			choice: undefined,
			search: "?a=1",
		})
		expect(languageQueryOf("?lang=")).toEqual({ present: true, choice: undefined, search: "" })
		expect(languageQueryOf("?lang")).toEqual({ present: true, choice: undefined, search: "" })
	})

	it("does not read a parameter that merely begins with lang", () => {
		expect(languageQueryOf("?language=th&langs=en")).toEqual({
			present: false,
			choice: undefined,
			search: "?language=th&langs=en",
		})
	})

	it("reads no choice from a query with no parameter", () => {
		expect(languageQueryOf("")).toEqual({ present: false, choice: undefined, search: "" })
		expect(languageQueryOf("?a=1")).toEqual({ present: false, choice: undefined, search: "?a=1" })
	})

	it("decodes the choice, and refuses invalid percent-encoding", () => {
		expect(languageQueryOf("?lang=%74h").choice).toBe("th")
		expect(languageQueryOf("?lang=%E0%A4%A").choice).toBeUndefined()
	})
})

describe("the Language menu link", () => {
	it("adds the parameter to a page address", () => {
		expect(languageChoiceLink("/blog/", "th")).toBe(`/blog/?${LANGUAGE_CHOICE_PARAM}=th`)
		expect(languageChoiceLink("/th/sign-in/", "en")).toBe(
			`/th/sign-in/?${LANGUAGE_CHOICE_PARAM}=en`,
		)
	})

	it("joins a path that already carries a query with &, never a second ?", () => {
		expect(languageChoiceLink("/x?a=1", "th")).toBe(`/x?a=1&${LANGUAGE_CHOICE_PARAM}=th`)
	})
})
