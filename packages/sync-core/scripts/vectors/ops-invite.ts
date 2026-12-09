import {
	checkJoinRequest,
	formatInviteLink,
	inviteIdOf,
	type JsonObject,
	makeJoinRequest,
	type PublicKeys,
	parseInviteLink,
	toHex,
	validateInviteCreate,
	validateInvitesResponse,
	validateJoinRequest,
	validateJoinStatus,
	type WireResult,
} from "../../src/index"
import { asJson, bytesOf, type Handler, type Inputs, str, streamOf, text } from "./helpers"

/** The public keys a case names, as lowercase hex. */
function publicKeysOf(inputs: Inputs): PublicKeys {
	const keys = inputs["publicKeys"] as { readonly x25519: string; readonly ed25519: string }
	return { x25519: keys.x25519, ed25519: keys.ed25519 }
}

/** A wire check's answer: the decoded value, or the code and field refused. */
function wireOutcome(result: WireResult<unknown>): JsonObject {
	return result.ok
		? { ok: true, value: asJson(result.value) }
		: { ok: false, code: result.code, field: result.field }
}

/** Invite ids, join requests, invite links and the invite messages (ADR 0010, decisions 1 to 4). */
export const INVITE_OPS: Record<string, Handler> = {
	"invite-id": (inputs) => ({ inviteId: toHex(inviteIdOf(bytesOf(inputs, "secret"))) }),
	"join-request-make": (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const request = makeJoinRequest({
			secret: bytesOf(inputs, "secret"),
			spaceId: str(inputs, "spaceId"),
			accountId: str(inputs, "accountId"),
			publicKeys: publicKeysOf(inputs),
			name: str(inputs, "name"),
			random: stream.random,
		})
		stream.assertUsed()
		return { request: asJson(request) }
	},
	"join-request-check": (inputs) => {
		const result = checkJoinRequest({
			secret: bytesOf(inputs, "secret"),
			spaceId: text(inputs, "spaceId"),
			request: inputs["request"],
		})
		if (!result.ok) return { ok: false, problem: result.problem }
		return {
			ok: true,
			accountId: result.accountId,
			publicKeys: asJson(result.publicKeys),
			name: result.name,
			safetyCode: result.safetyCode,
		}
	},
	"invite-link-format": (inputs) => {
		const relay = inputs["relay"]
		return {
			link: formatInviteLink({
				spaceId: str(inputs, "spaceId"),
				genesisHash: bytesOf(inputs, "genesis"),
				inviter: str(inputs, "inviter"),
				secret: bytesOf(inputs, "secret"),
				...(typeof relay === "string" ? { relay } : {}),
			}),
		}
	},
	"invite-link-parse": (inputs) => {
		const link = parseInviteLink(text(inputs, "text"))
		return {
			spaceId: link.spaceId,
			genesis: toHex(link.genesisHash),
			inviter: link.inviter,
			secret: toHex(link.secret),
			...(link.relay === undefined ? {} : { relay: link.relay }),
		}
	},
	"wire-invite-create": (inputs) => wireOutcome(validateInviteCreate(inputs)),
	"wire-join-request": (inputs) => wireOutcome(validateJoinRequest(inputs)),
	"wire-invites-response": (inputs) => wireOutcome(validateInvitesResponse(inputs)),
	"wire-join-status": (inputs) => wireOutcome(validateJoinStatus(inputs)),
}
