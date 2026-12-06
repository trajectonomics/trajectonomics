import { describe, expect, it } from "bun:test"
import { acceptedIssuers } from "./issuers"

const CURRENT = "https://platform.trajectonomics.com"
const LEGACY = "https://auth.trajectonomics.com"

describe("acceptedIssuers", () => {
	it("accepts only the current issuer when the legacy list is missing or empty", () => {
		expect(acceptedIssuers(CURRENT, undefined)).toEqual([CURRENT])
		expect(acceptedIssuers(CURRENT, "")).toEqual([CURRENT])
		expect(acceptedIssuers(CURRENT, " , , ")).toEqual([CURRENT])
	})

	it("parses one comma-separated list, trimming each entry and dropping empties", () => {
		expect(acceptedIssuers(CURRENT, ` ${LEGACY} , ,https://old.example `)).toEqual([
			CURRENT,
			LEGACY,
			"https://old.example",
		])
	})

	it("keeps the current issuer first and drops a repeat of it", () => {
		expect(acceptedIssuers(CURRENT, `${CURRENT},${LEGACY}`)).toEqual([CURRENT, LEGACY])
	})

	it("does not normalise a trailing slash, so a token's iss must match a listed value exactly", () => {
		expect(acceptedIssuers(CURRENT, `${LEGACY}/`)).toEqual([CURRENT, `${LEGACY}/`])
	})
})
