import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { utf8 } from "./bytes"
import { parseRecord } from "./record-plaintext"

const canonical =
	'{"device":"device-1","fields":{"balance":["1050.00",4],"count":3,"flag":true,"none":null},"id":"acct-cash","type":"account","v":1}'

const refuse = (text: string): string => codeOf(() => parseRecord(utf8(text)))

describe("parseRecord", () => {
	test("accepts the canonical record JSON", () => {
		const record = parseRecord(utf8(canonical))
		expect(record.id).toBe("acct-cash")
		expect(record.fields["count"]).toBe(3)
	})

	test("refuses a record that is missing a member, has an extra one, or has the wrong types", () => {
		expect(refuse('{"device":"d","fields":{},"id":"x","type":"account"}')).toBe("invalid-plaintext")
		expect(refuse('{"device":"d","extra":1,"fields":{},"id":"x","type":"account","v":1}')).toBe(
			"invalid-plaintext",
		)
		expect(refuse('{"device":"d","fields":{},"id":"x","type":"account","v":2}')).toBe(
			"invalid-plaintext",
		)
		expect(refuse('{"device":"d","fields":{},"id":1,"type":"account","v":1}')).toBe(
			"invalid-plaintext",
		)
		expect(refuse('{"device":"d","fields":{},"id":"x","type":"account","v":1.0}')).toBe(
			"invalid-plaintext",
		)
	})

	test("refuses a float in any spelling, anywhere in the record", () => {
		for (const number of ["1.0", "1e2", "1.5", "-0.0", "9007199254740993"]) {
			expect(refuse(canonical.replace('"count":3', `"count":${number}`))).toBe("invalid-plaintext")
		}
		expect(refuse(canonical.replace('"count":3', '"count":[1.25]'))).toBe("invalid-plaintext")
	})

	test("refuses text that is valid JSON but not the canonical form: order, whitespace, escapes", () => {
		expect(refuse('{"v":1,"type":"account","id":"x","fields":{},"device":"d"}')).toBe(
			"invalid-plaintext",
		)
		expect(refuse(` ${canonical}`)).toBe("invalid-plaintext")
		expect(refuse(canonical.replace('"acct-cash"', '"\\u0061cct-cash"'))).toBe("invalid-plaintext")
		expect(refuse(canonical.replace('"acct-cash"', '"\\ud800"'))).toBe("invalid-plaintext")
	})

	test("refuses text that is not JSON, and bytes that are not UTF-8", () => {
		expect(refuse("{")).toBe("invalid-plaintext")
		expect(codeOf(() => parseRecord(Uint8Array.of(0x7b, 0xff, 0x7d)))).toBe("invalid-plaintext")
	})
})
