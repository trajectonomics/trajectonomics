import { refusedByError, refusedWhen, type Target } from "./target"

/**
 * The kit link parser, read from its one link text (ADR 0012, decision 3). Any text may still be a valid link
 * (another kit key is another valid key), so no mutant of the text is required to be refused.
 */
const kitLinkParse: Target = {
	name: "kit-link-parse",
	op: "kit-link-parse",
	spec: {
		params: ["link"],
		leaves: { link: "text" },
		free: [""],
	},
	candidates: (v) =>
		v.cases("kit.json", "kit-link-parse").map((c) => ({
			name: c.name,
			input: { link: c.inputs["link"] },
		})),
	refused: refusedByError,
}

/** The kit challenge verifier: every signed field and the signature are bound (ADR 0012, decision 4). */
const kitChallengeVerify: Target = {
	name: "kit-challenge-verify",
	op: "kit-challenge-verify",
	spec: {
		params: ["publicKey", "owner", "kitId", "holder", "challengeId", "nonce", "signature"],
		leaves: {
			publicKey: "hex32",
			owner: "text",
			kitId: "hex16",
			holder: "text",
			challengeId: "hex16",
			nonce: "hex32",
			signature: "hex64",
		},
		bound: ["publicKey", "owner", "kitId", "holder", "challengeId", "nonce", "signature"],
	},
	candidates: (v) =>
		v.cases("kit.json", "kit-challenge-verify").map((c) => ({
			name: c.name,
			input: {
				publicKey: c.inputs["publicKey"],
				owner: c.inputs["owner"],
				kitId: c.inputs["kitId"],
				holder: c.inputs["holder"],
				challengeId: c.inputs["challengeId"],
				nonce: c.inputs["nonce"],
				signature: c.inputs["signature"],
			},
		})),
	refused: refusedWhen("verifies", false),
}

/** The key-change request verifier: the space, account and both new public keys are bound (ADR 0012, decision 5). */
const keyChangeRequestVerify: Target = {
	name: "key-change-request-verify",
	op: "key-change-request-verify",
	spec: {
		params: ["spaceId", "accountId", "x25519", "ed25519", "signature"],
		leaves: {
			spaceId: "hex16",
			accountId: "text",
			x25519: "hex32",
			ed25519: "hex32",
			signature: "hex64",
		},
		bound: ["spaceId", "accountId", "x25519", "ed25519", "signature"],
	},
	candidates: (v) =>
		v.cases("kit.json", "key-change-request-verify").map((c) => ({
			name: c.name,
			input: {
				spaceId: c.inputs["spaceId"],
				accountId: c.inputs["accountId"],
				x25519: c.inputs["x25519"],
				ed25519: c.inputs["ed25519"],
				signature: c.inputs["signature"],
			},
		})),
	refused: refusedWhen("verifies", false),
}

export const KIT_TARGETS: Target[] = [kitLinkParse, kitChallengeVerify, keyChangeRequestVerify]
