import { errorOr, refusedByError, refusedWhen, type Target } from "./target"

const cased =
	(file: string, op: string): Target["candidates"] =>
	(vectors) =>
		vectors.cases(file, op).map((c) => ({ name: c.name, input: c.inputs }))

/** A wire check of an invite body. A changed value may stay valid, so only the typed and slow oracles apply. */
const inviteWire = (name: string, leaves: Record<string, string>): Target => ({
	name,
	op: name,
	spec: { json: [""], retype: [""], leaves, free: [""] },
	candidates: cased("invite.json", name),
	refused: refusedWhen("ok", false),
	neverThrows: true,
})

const inviteLinkParse: Target = {
	name: "invite-link-parse",
	op: "invite-link-parse",
	spec: { params: ["text"], leaves: { text: "text" }, free: [""] },
	candidates: cased("invite.json", "invite-link-parse"),
	refused: refusedByError,
}

/** A join request's MAC binds its secret and space, so changing either must be refused. */
const joinRequestCheck: Target = {
	name: "join-request-check",
	op: "join-request-check",
	spec: {
		json: ["request"],
		params: ["secret", "spaceId"],
		leaves: { secret: "hex32", spaceId: "hex16" },
		bound: ["secret", "spaceId"],
		free: [""],
	},
	candidates: cased("invite.json", "join-request-check"),
	refused: errorOr("ok", false),
}

const shareRecord: Target = {
	name: "share-record",
	op: "share-record",
	spec: {
		json: ["values"],
		params: ["type", "id"],
		leaves: { type: "text", id: "text" },
		free: [""],
	},
	candidates: cased("share-records.json", "share-record"),
	refused: refusedWhen("ok", false),
}

/** The parsers of ADR 0010: invite links, join requests, the invite wire messages and sharing records. */
export const INVITE_TARGETS: Target[] = [
	inviteLinkParse,
	joinRequestCheck,
	inviteWire("wire-invite-create", { invite_id: "hex16", role: "text", expires_at: "int" }),
	inviteWire("wire-join-request", {
		account_id: "text",
		"public_keys.x25519": "hex32",
		"public_keys.ed25519": "hex32",
		mac: "b64u32",
		card: "b64u",
	}),
	inviteWire("wire-invites-response", {}),
	inviteWire("wire-join-status", { status: "text" }),
	shareRecord,
]
