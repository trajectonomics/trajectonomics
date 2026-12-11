import { describe, expect, test } from "bun:test"
import { configFrom } from "./config"

const TOKEN = "t".repeat(40)
const PERSON = "acc-person"

function env(overrides: Record<string, string> = {}): Record<string, string> {
	return {
		MCP_RELAY_URL: "https://sync.trajectonomics.com",
		MCP_RELAY_AUTH: "platform",
		MCP_RELAY_TOKEN: "relay-token-for-tests",
		MCP_ACCOUNT_ID: "traj-mcp",
		MCP_IDENTITY_X25519_HEX: "ab".repeat(32),
		MCP_IDENTITY_ED25519_SEED_HEX: "cd".repeat(32),
		MCP_TOKENS: `${PERSON}=${TOKEN}`,
		...overrides,
	}
}

describe("configFrom", () => {
	test("a full setting parses, grants included", () => {
		const result = configFrom(env({ MCP_GRANTS: `${PERSON}=${"a".repeat(32)},${"b".repeat(32)}` }))
		expect(result.ok).toBe(true)
		if (result.ok) {
			expect(result.config.relayUrl).toBe("https://sync.trajectonomics.com")
			expect(result.config.grants.get(PERSON)).toEqual(["a".repeat(32), "b".repeat(32)])
			expect(result.config.identity.publicKeys.x25519).toHaveLength(64)
		}
	})

	test("none mode needs no relay token", () => {
		const result = configFrom(env({ MCP_RELAY_AUTH: "none", MCP_RELAY_TOKEN: "" }))
		expect(result.ok).toBe(true)
	})

	test("a machine client replaces the static relay token in platform mode", () => {
		const result = configFrom(
			env({
				MCP_RELAY_TOKEN: "",
				MCP_CLIENT_KEY_HEX: "ef".repeat(32),
				MCP_CLIENT_KID: "mcp-reader-1",
			}),
		)
		expect(result.ok).toBe(true)
		if (result.ok) {
			expect(result.config.relayToken).toBeUndefined()
			expect(result.config.machineClient?.kid).toBe("mcp-reader-1")
			expect(result.config.machineClient?.tokenEndpoint).toBe(
				"https://platform.trajectonomics.com/api/auth/oauth2/token",
			)
			expect(result.config.machineClient?.seed).toHaveLength(32)
		}
	})

	test("a static token and a client key together are a problem, as is a key in none mode", () => {
		const both = configFrom(
			env({ MCP_CLIENT_KEY_HEX: "ef".repeat(32), MCP_CLIENT_KID: "mcp-reader-1" }),
		)
		expect(both.ok).toBe(false)
		if (!both.ok) expect(both.errors.join("\n")).toContain("not both")

		const none = configFrom(
			env({
				MCP_RELAY_AUTH: "none",
				MCP_RELAY_TOKEN: "",
				MCP_CLIENT_KEY_HEX: "ef".repeat(32),
				MCP_CLIENT_KID: "mcp-reader-1",
			}),
		)
		expect(none.ok).toBe(false)
		if (!none.ok) expect(none.errors.join("\n")).toContain("platform mode")
	})

	test("a client key without its kid, or with a plain-http endpoint, is a problem", () => {
		const noKid = configFrom(env({ MCP_RELAY_TOKEN: "", MCP_CLIENT_KEY_HEX: "ef".repeat(32) }))
		expect(noKid.ok).toBe(false)
		if (!noKid.ok) expect(noKid.errors.join("\n")).toContain("MCP_CLIENT_KID")

		const plain = configFrom(
			env({
				MCP_RELAY_TOKEN: "",
				MCP_CLIENT_KEY_HEX: "ef".repeat(32),
				MCP_CLIENT_KID: "mcp-reader-1",
				MCP_TOKEN_ENDPOINT: "http://example.com/token",
			}),
		)
		expect(plain.ok).toBe(false)
		if (!plain.ok) expect(plain.errors.join("\n")).toContain("MCP_TOKEN_ENDPOINT")
	})

	test("every problem is reported at once, and no secret value leaks into one", () => {
		const result = configFrom({
			MCP_RELAY_URL: "http://example.com",
			MCP_TOKENS: `${PERSON}=short-secret`,
		})
		expect(result.ok).toBe(false)
		if (!result.ok) {
			const text = result.errors.join("\n")
			expect(text).toContain("MCP_RELAY_URL")
			expect(text).toContain("MCP_RELAY_TOKEN")
			expect(text).toContain("MCP_ACCOUNT_ID")
			expect(text).toContain("MCP_IDENTITY_X25519_HEX")
			expect(text).not.toContain("short-secret")
		}
	})

	test("the admin secret is optional, but a short one is a problem", () => {
		const plain = configFrom(env({}))
		if (!plain.ok) throw new Error(plain.errors.join(", "))
		expect(plain.config.adminSecret).toBeUndefined()
		const short = configFrom(env({ MCP_ADMIN_SECRET: "too-short" }))
		expect(short.ok).toBe(false)
		if (!short.ok) expect(short.errors.join("\n")).toContain("MCP_ADMIN_SECRET")
		const good = configFrom(env({ MCP_ADMIN_SECRET: "s".repeat(40) }))
		if (!good.ok) throw new Error(good.errors.join(", "))
		expect(good.config.adminSecret).toBe("s".repeat(40))
	})

	test("a grant for an account with no token is a problem", () => {
		const result = configFrom(env({ MCP_GRANTS: `acc-other=${"a".repeat(32)}` }))
		expect(result.ok).toBe(false)
		if (!result.ok) expect(result.errors.join("\n")).toContain("acc-other")
	})
})
