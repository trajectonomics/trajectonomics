import { describe, expect, it } from "bun:test"
import { shouldRetry } from "./retry"

const CLASH = '✘ [ERROR] Address already in use (socket "direct:1:default").'

describe("shouldRetry", () => {
	it("retries the first attempt when the port was already in use", () => {
		expect(shouldRetry(CLASH, 1)).toBe(true)
	})

	it("does not retry another early exit", () => {
		expect(shouldRetry("✘ [ERROR] The build failed", 1)).toBe(false)
	})

	it("does not retry a second port clash", () => {
		expect(shouldRetry(CLASH, 2)).toBe(false)
	})
})
