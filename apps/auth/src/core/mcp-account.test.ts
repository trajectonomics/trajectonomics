import { describe, expect, it } from "bun:test"
import {
	issuedViewOf,
	issueWindowOf,
	MCP_TOKEN_TTL_MS,
	MCP_UNAVAILABLE,
	mcpAnswerOf,
} from "./mcp-account"

describe("issueWindowOf and issuedViewOf", () => {
	it("opens a window one TTL long, and reads as one live token", () => {
		const window = issueWindowOf(1000)
		expect(window).toEqual({ issuedAt: 1000, expiresAt: 1000 + MCP_TOKEN_TTL_MS })
		const view = issuedViewOf(window)
		expect(view.active).toBe(true)
		expect(view.revokedAt).toBeNull()
		expect(view.lastUsedAt).toBeNull()
		expect(Date.parse(view.expiresAt) - Date.parse(view.issuedAt)).toBe(MCP_TOKEN_TTL_MS)
	})
})

describe("mcpAnswerOf", () => {
	it("reads the MCP status reply, times as ISO strings", () => {
		const answer = mcpAnswerOf({
			tokens: [
				{ issuedAt: 1000, expiresAt: 2000, revokedAt: null, lastUsedAt: 1500, active: true },
			],
			events: [{ kind: "issued", at: 1000 }],
		})
		expect(answer.available).toBe(true)
		expect(answer.tokens[0]?.issuedAt).toBe(new Date(1000).toISOString())
		expect(answer.tokens[0]?.lastUsedAt).toBe(new Date(1500).toISOString())
		expect(answer.tokens[0]?.active).toBe(true)
		expect(answer.events).toEqual([{ kind: "issued", at: new Date(1000).toISOString() }])
	})

	it("drops rows that do not read, and refuses a reply of any other shape", () => {
		const answer = mcpAnswerOf({
			tokens: [{ issuedAt: "soon", expiresAt: 2000, active: true }, null],
			events: [{ kind: "exploded", at: 1000 }],
		})
		expect(answer).toEqual({ available: true, tokens: [], events: [] })
		expect(mcpAnswerOf(null)).toEqual(MCP_UNAVAILABLE)
		expect(mcpAnswerOf({ error: "unauthorized" })).toEqual(MCP_UNAVAILABLE)
		expect(mcpAnswerOf("nope")).toEqual(MCP_UNAVAILABLE)
	})
})
