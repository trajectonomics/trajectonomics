import { expect, test } from "bun:test"
import { accountsOf, configFrom } from "./config"

test("every setting has a default, and the stage is allow-list", () => {
	const result = configFrom({})
	expect(result).toEqual({
		ok: true,
		config: {
			issuer: "https://platform.trajectonomics.com",
			audience: "https://sync.trajectonomics.com",
			stage: "allow-list",
			allowedAccounts: new Set(),
			historyDays: 30,
			rateLimitPerHour: 10_000,
			maxSpaceBytes: 268_435_456,
			maxSpaces: 20,
		},
	})
})

test("every problem is reported, not only the first", () => {
	const result = configFrom({
		RELAY_ISSUER: "http://platform.example",
		RELAY_AUDIENCE: "not a url",
		RELAY_STAGE: "beta",
		RELAY_HISTORY_DAYS: "0",
		RELAY_MAX_SPACES: "many",
	})
	expect(result.ok).toBe(false)
	if (result.ok) return
	expect(result.errors).toHaveLength(5)
	expect(result.errors.join("\n")).toContain("RELAY_ISSUER must be an https URL")
	expect(result.errors.join("\n")).toContain("RELAY_AUDIENCE must be an https URL")
	expect(result.errors.join("\n")).toContain('RELAY_STAGE must be "allow-list" or "open"')
	expect(result.errors.join("\n")).toContain("RELAY_HISTORY_DAYS must be a whole number")
	expect(result.errors.join("\n")).toContain("RELAY_MAX_SPACES must be a whole number")
})

test("the allow-list is comma-separated, trimmed, and empty admits nobody", () => {
	expect([...accountsOf("acc-ana, acc-ben,,")]).toEqual(["acc-ana", "acc-ben"])
	expect(accountsOf(undefined).size).toBe(0)
	expect(accountsOf("  ").size).toBe(0)
})

test("open is a stage", () => {
	const result = configFrom({ RELAY_STAGE: "open" })
	expect(result.ok && result.config.stage).toBe("open")
})
