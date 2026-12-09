import {
	DEFAULT_RELAY,
	fromHex,
	type InviteLink,
	inviteIdOf,
	type JoinRequest,
	makeJoinRequest,
	parseInviteLink,
	safetyCode,
	toHex,
} from "@trajectonomics/sync-core"
import type { HandlerDeps } from "./handler"
import { clientOf, firstLine, json } from "./handler-shared"

/** The invite setup: this server asks to join the linked space as a reader, and the person approves it in OpenJot. */
export async function setupInvite(
	deps: HandlerDeps,
	accountId: string,
	body: unknown,
): Promise<Response> {
	const fields = fieldsOf(body)
	const link = linkOf(fields["link"])
	if (link === undefined) return json(400, { error: "link-required-or-bad" })
	if ((link.relay ?? DEFAULT_RELAY) !== deps.config.relayUrl) {
		return json(400, { error: "relay-mismatch", configuredRelay: deps.config.relayUrl })
	}
	if (deps.config.relayAuth === "none") {
		return json(400, {
			error: "join-unsupported-in-none-mode",
			detail:
				"A none-mode relay has one account, and a join must come from the invitee account. Admit this server while the relay runs in platform mode, or switch the relay to platform mode.",
		})
	}
	const name = nameOf(fields["name"])
	const request = requestOf(deps, link, name)
	if (request === undefined) return json(400, { error: "bad-name" })
	try {
		await clientOf(deps).join(link.spaceId, toHex(inviteIdOf(link.secret)), request)
	} catch (error) {
		return json(502, { error: "relay-refused", detail: firstLine(error) })
	}
	await deps.store.addGrant(accountId, link.spaceId)
	return json(201, pendingBody(deps, link, name))
}

function fieldsOf(body: unknown): Readonly<Record<string, unknown>> {
	return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {}
}

function linkOf(text: unknown): InviteLink | undefined {
	if (typeof text !== "string" || text === "") return undefined
	try {
		return parseInviteLink(text)
	} catch {
		return undefined
	}
}

function nameOf(value: unknown): string {
	return typeof value === "string" && value !== "" ? value : "OpenJot MCP"
}

function requestOf(deps: HandlerDeps, link: InviteLink, name: string): JoinRequest | undefined {
	try {
		return makeJoinRequest({
			secret: link.secret,
			spaceId: link.spaceId,
			accountId: deps.config.accountId,
			publicKeys: deps.config.identity.publicKeys,
			name,
			random: deps.random,
		})
	} catch {
		return undefined
	}
}

function pendingBody(deps: HandlerDeps, link: InviteLink, name: string): unknown {
	const { x25519, ed25519 } = deps.config.identity.publicKeys
	return {
		spaceId: link.spaceId,
		status: "pending-approval",
		card: name,
		safetyCode: safetyCode({ x25519: fromHex(x25519), ed25519: fromHex(ed25519) }),
		nextSteps:
			"Approve this join request in OpenJot, checking the card name and safety code match.",
	}
}
