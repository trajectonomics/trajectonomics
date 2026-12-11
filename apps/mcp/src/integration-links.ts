import { entryHash, formatInviteLink, inviteIdOf, toHex } from "@trajectonomics/sync-core"
import { systemRandom } from "./core/random"
import type { OwnerSpace } from "./sync/test-owner"

/** The bearer token the test person presents to the MCP server. */
export const PERSON_TOKEN = "p".repeat(40)

export async function inviteLink(
	space: OwnerSpace,
	call: (method: string, path: string, body?: unknown) => Promise<void>,
	relayOrigin: string,
): Promise<string> {
	const secret = systemRandom(32)
	await call("POST", `/v1/spaces/${space.spaceId}/invites`, {
		invite_id: toHex(inviteIdOf(secret)),
		role: "reader",
		expires_at: Date.now() + 3_600_000,
	})
	return formatInviteLink({
		spaceId: space.spaceId,
		genesisHash: entryHash(space.genesis),
		inviter: space.ownerId,
		secret,
		relay: relayOrigin,
	})
}

export async function toolCall(
	origin: string,
	name: string,
	args: unknown,
	token: string = PERSON_TOKEN,
): Promise<unknown> {
	const reply = await fetch(`${origin}/mcp`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args },
		}),
	})
	if (!reply.ok) throw new Error(`tools/call answered ${reply.status}: ${await reply.text()}`)
	const body = (await reply.json()) as {
		result?: { structuredContent?: unknown; isError?: boolean; content?: { text?: string }[] }
	}
	if (body.result?.isError === true)
		throw new Error(`tool refused: ${body.result.content?.[0]?.text ?? "unknown"}`)
	return body.result?.structuredContent
}
