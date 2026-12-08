import { describe, expect, test } from "bun:test"
import { configFrom, type Env } from "./config"

const TOKEN = "t".repeat(32)

function okConfig(env: Env) {
	const result = configFrom(env)
	if (!result.ok) throw new Error(`refused: ${result.errors.join("; ")}`)
	return result.config
}

function errorsOf(env: Env): readonly string[] {
	const result = configFrom(env)
	return result.ok ? [] : result.errors
}

describe("configFrom", () => {
	test("the defaults are none mode, loopback, port 8787, the local account, and no cap", () => {
		expect(okConfig({})).toEqual({
			auth: "none",
			host: "127.0.0.1",
			port: 8787,
			token: null,
			account: "local",
			issuer: "https://platform.trajectonomics.com",
			audience: "https://sync.trajectonomics.com",
			dataDir: "./data",
			historyDays: 30,
			rateLimitPerHour: 10000,
			maxSpaceBytes: null,
		})
	})

	test("an empty setting counts as unset", () => {
		expect(okConfig({ RELAY_HOST: "", RELAY_PORT: "" }).port).toBe(8787)
	})

	test("a non-loopback host without a token is refused", () => {
		expect(errorsOf({ RELAY_HOST: "0.0.0.0" })).toEqual([
			"RELAY_TOKEN is required when RELAY_HOST is 0.0.0.0, not a loopback address",
		])
	})

	test("a non-loopback host with a long token is accepted", () => {
		expect(okConfig({ RELAY_HOST: "0.0.0.0", RELAY_TOKEN: TOKEN }).token).toBe(TOKEN)
	})

	test("a token shorter than 32 characters is refused, even on loopback", () => {
		expect(errorsOf({ RELAY_TOKEN: "short" })).toEqual([
			"RELAY_TOKEN must be at least 32 characters",
		])
	})

	test("platform mode refuses a token", () => {
		expect(errorsOf({ RELAY_AUTH: "platform", RELAY_TOKEN: TOKEN })).toEqual([
			"RELAY_TOKEN is for none mode only: platform mode checks JWTs",
		])
	})

	test("platform mode needs no token off loopback", () => {
		expect(okConfig({ RELAY_AUTH: "platform", RELAY_HOST: "0.0.0.0" }).auth).toBe("platform")
	})

	test("bad numbers and modes are refused, and every problem is reported", () => {
		const errors = errorsOf({
			RELAY_PORT: "70000",
			RELAY_HISTORY_DAYS: "0",
			RELAY_RATE_LIMIT: "ten",
			RELAY_MAX_SPACE_BYTES: "1.5",
			RELAY_AUTH: "oauth",
		})
		expect(errors).toHaveLength(5)
		expect(errors[0]).toContain("RELAY_PORT must be a whole number from 0 to 65535")
	})

	test("port 0 picks a free port, and the issuer and audience must be URLs", () => {
		expect(okConfig({ RELAY_PORT: "0" }).port).toBe(0)
		expect(errorsOf({ RELAY_ISSUER: "not a url" })).toEqual([
			'RELAY_ISSUER must be a URL, got "not a url"',
		])
	})

	test("a space cap and a history window are read as whole numbers", () => {
		const config = okConfig({ RELAY_MAX_SPACE_BYTES: "1048576", RELAY_HISTORY_DAYS: "7" })
		expect(config.maxSpaceBytes).toBe(1048576)
		expect(config.historyDays).toBe(7)
	})

	test("a token with whitespace is refused", () => {
		expect(errorsOf({ RELAY_TOKEN: `${"t".repeat(20)} ${"t".repeat(20)}` })).toEqual([
			"RELAY_TOKEN must not contain whitespace",
		])
	})

	test("one trailing slash is dropped from the issuer, and a non-https issuer is refused unless it is loopback", () => {
		expect(okConfig({ RELAY_ISSUER: "https://id.example/" }).issuer).toBe("https://id.example")
		expect(okConfig({ RELAY_ISSUER: "http://127.0.0.1:9" }).issuer).toBe("http://127.0.0.1:9")
		expect(okConfig({ RELAY_ISSUER: "http://[::1]:9" }).issuer).toBe("http://[::1]:9")
		expect(errorsOf({ RELAY_ISSUER: "http://id.example" })).toEqual([
			'RELAY_ISSUER must be https, or http on a loopback address, got "http://id.example"',
		])
	})
})
