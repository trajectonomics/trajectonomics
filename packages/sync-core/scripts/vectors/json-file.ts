import type { VectorFile } from "./helpers"
import { arrayText, mixedText } from "./nested"
import { casesOf } from "./ops"

/**
 * The one JSON reading rule (ADR 0010, decision 1), replayed by both clients: each case is a text and
 * the value it reads as, or the `invalid-input` refusal of the whole text. The inputs are texts with
 * their escapes written out, so no case carries a lone surrogate itself.
 */
export async function jsonFile(): Promise<VectorFile> {
	const cases = await casesOf([
		["a repeated member name keeps its last value", "json-read", { text: '{"a":1,"a":2}' }],
		[
			"a repeated name inside a nested object keeps its last value at its first place",
			"json-read",
			{ text: '{"x":{"b":1,"a":2,"b":3}}' },
		],
		["-0 reads as 0", "json-read", { text: "-0" }],
		[
			"negative zero in an array reads as 0, however it is spelt",
			"json-read",
			{ text: "[-0,-0.0,-0e5]" },
		],
		["1e2 reads as the integer 100", "json-read", { text: "1e2" }],
		["1.5 reads as 1.5", "json-read", { text: "1.5" }],
		["an integer past 2^53 reads as the nearest double", "json-read", { text: "9007199254740993" }],
		["1e400 is refused", "json-read", { text: "1e400" }],
		["-1e400 is refused", "json-read", { text: "-1e400" }],
		["a 400-digit integer is refused", "json-read", { text: `1${"0".repeat(399)}` }],
		["64 nested arrays are accepted", "json-read", { text: arrayText(64) }],
		["65 nested arrays are refused", "json-read", { text: arrayText(65) }],
		[
			"65 nested objects are refused",
			"json-read",
			{ text: `${'{"a":'.repeat(64)}{}${"}".repeat(64)}` },
		],
		["64 levels of arrays and objects together are accepted", "json-read", { text: mixedText(64) }],
		["a string with the escape \\ud800 is refused", "json-read", { text: '"\\ud800"' }],
		["a member name with the escape \\ud800 is refused", "json-read", { text: '{"\\ud800":1}' }],
		[
			"a surrogate pair written as two escapes reads as one character",
			"json-read",
			{ text: '"\\ud83d\\ude00"' },
		],
		[
			"the member name $serde_json::private::RawValue is an ordinary name",
			"json-read",
			{ text: '{"$serde_json::private::RawValue":"x"}' },
		],
		["a lone brace is refused", "json-read", { text: "{" }],
		["two values in one text are refused", "json-read", { text: "1 2" }],
		["a leading byte order mark is refused", "json-read", { text: "﻿1" }],
		["whitespace around a value is accepted", "json-read", { text: " \t\r\n[1,2]\n " }],
		["an empty text is refused", "json-read", { text: "" }],
	])
	return {
		note: "The one JSON reading rule (ADR 0010, decision 1). Each case is a text and the value it reads as, or {error: invalid-input} for the whole text. Both clients replay this file.",
		cases,
	}
}
