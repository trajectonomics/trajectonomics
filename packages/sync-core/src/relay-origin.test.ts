import { describe, expect, test } from "bun:test"
import { isRelayOrigin } from "./index"

describe("relay origins (ADR 0010, decision 2)", () => {
	test.each([
		["https://sync.example.org", true],
		["https://sync.example.org:8443", true],
		["https://[::1]:8443", true],
		["http://localhost:8080", true],
		["http://127.0.0.1:8080", true],
		["https://sync.example.org:443", false],
		["http://localhost", false],
		["http://localhost:80", false],
		["http://example.org:8080", false],
		["https://Sync.example.org", false],
		["https://sync.example.org/", false],
		["https://sync.example.org:70000", false],
		["ftp://sync.example.org", false],
		[42, false],
	])("%p is a relay origin: %p", (text, expected) => {
		expect(isRelayOrigin(text)).toBe(expected)
	})
})
