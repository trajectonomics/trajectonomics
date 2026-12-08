import { describe, expect, it } from "bun:test"
import { isAppError } from "../../errors"
import { DEFAULT_RELAY_ORIGIN, parseRelayOrigin, relayOriginFrom } from "./origin"

describe("parseRelayOrigin", () => {
	it.each([
		["https://sync.trajectonomics.com", "https://sync.trajectonomics.com"],
		["https://sync.example.com/", "https://sync.example.com"],
		["https://Sync.Example.com", "https://sync.example.com"],
		["http://127.0.0.1:8787", "http://127.0.0.1:8787"],
		["http://localhost:3000", "http://localhost:3000"],
		["http://[::1]:8787", "http://[::1]:8787"],
	])("accepts %s as the origin %s", (text, origin) => {
		expect(parseRelayOrigin(text)).toBe(origin)
	})

	it.each([
		"http://sync.example.com",
		"http://127.0.0.1",
		"http://localhost:",
		"ftp://sync.example.com",
		"https://sync.example.com/path",
		"https://sync.example.com//",
		"https://sync.example.com?query=1",
		"https://sync.example.com/?",
		"https://sync.example.com#fragment",
		"https://user:secret@sync.example.com",
		" https://sync.example.com",
		"https://sync example.com",
		"",
		"not a url",
	])("refuses %j as sync_bad_relay_url", (text) => {
		const outcome = parseRelayOrigin(text)
		expect(isAppError(outcome)).toBe(true)
		if (!isAppError(outcome)) throw new Error("the origin was accepted")
		expect(outcome.body.code).toBe("sync_bad_relay_url")
		expect(outcome.body.exitCode).toBe(3)
	})

	it("never echoes a refused text, so a credential typed into it stays out of the output", () => {
		const outcome = parseRelayOrigin("https://user:secret-token@sync.example.com/path")
		if (!isAppError(outcome)) throw new Error("the origin was accepted")
		expect(JSON.stringify(outcome.body)).not.toContain("secret-token")
	})
})

describe("relayOriginFrom", () => {
	it("uses --relay first, then TRAJ_SYNC_URL, then the hosted relay", () => {
		expect(
			relayOriginFrom({
				flag: "http://127.0.0.1:9000",
				env: { TRAJ_SYNC_URL: "http://127.0.0.1:9001" },
			}),
		).toBe("http://127.0.0.1:9000")
		expect(
			relayOriginFrom({ flag: undefined, env: { TRAJ_SYNC_URL: "http://127.0.0.1:9001" } }),
		).toBe("http://127.0.0.1:9001")
		expect(relayOriginFrom({ flag: undefined, env: {} })).toBe(DEFAULT_RELAY_ORIGIN)
	})

	it("refuses an unusable TRAJ_SYNC_URL rather than falling back to the hosted relay", () => {
		const outcome = relayOriginFrom({
			flag: undefined,
			env: { TRAJ_SYNC_URL: "http://example.com" },
		})
		expect(isAppError(outcome)).toBe(true)
	})
})
