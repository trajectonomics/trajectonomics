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

	test("a grant for an account with no token is a problem", () => {
		const result = configFrom(env({ MCP_GRANTS: `acc-other=${"a".repeat(32)}` }))
		expect(result.ok).toBe(false)
		if (!result.ok) expect(result.errors.join("\n")).toContain("acc-other")
	})
})
