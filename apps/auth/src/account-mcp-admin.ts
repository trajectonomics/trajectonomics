/**
 * The calls to the MCP server's admin endpoint (ADR 0013): the binding fetch behind the shared
 * secret, the status read both panels share, and the token minting whose hash alone crosses.
 * Without the binding or a long enough secret, every call is `undefined` and nothing is issued.
 */
import type { Fetcher } from "@cloudflare/workers-types"
import { MCP_UNAVAILABLE, type McpAccountAnswer, mcpAnswerOf } from "./core/mcp-account"

/** What the calls are given: the MCP server's binding and the shared admin secret, both optional. */
export type McpInput = {
	readonly mcp?: Fetcher | undefined
	readonly adminSecret?: string | undefined
}

/** The admin route inside the MCP Worker, addressed as the binding reaches it. */
export const ADMIN_URL = "https://mcp.internal/admin/mcp-token"

/** The person's MCP status through the binding, or the unavailable answer when it cannot be read. */
export async function mcpStatusFor(input: McpInput, userId: string): Promise<McpAccountAnswer> {
	const body = await adminCall(input, "GET", `${ADMIN_URL}?accountId=${encodeURIComponent(userId)}`)
	return body === undefined ? MCP_UNAVAILABLE : mcpAnswerOf(body)
}

/** One admin call: the parsed JSON answer, or `undefined` when the MCP server would not answer. */
export async function adminCall(
	input: McpInput,
	method: string,
	url: string,
	body?: unknown,
): Promise<unknown> {
	if (!configured(input)) return undefined
	try {
		const secret = input.adminSecret ?? ""
		const init: { method: string; headers: Record<string, string>; body?: string } = {
			method,
			headers: {
				authorization: `Bearer ${secret}`,
				...(body === undefined ? {} : { "content-type": "application/json" }),
			},
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}
		const reply = await (input.mcp as Fetcher).fetch(url, init)
		if (!reply.ok) return undefined
		return (await reply.json()) as unknown
	} catch {
		return undefined
	}
}

/** Whether issuing can happen at all: a binding, and a secret long enough to be one. */
export function configured(input: McpInput): boolean {
	return input.mcp !== undefined && (input.adminSecret?.length ?? 0) >= 32
}

/** A fresh MCP token: `mcp_` and thirty-two random bytes as base64url, shown to its person once. */
export function tokenOf(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32))
	const base64 = btoa(String.fromCharCode(...bytes))
	return `mcp_${base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`
}

/** The hex SHA-256 of a token: the only form in which it crosses to the MCP server or rests there. */
export async function hashOf(token: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}
