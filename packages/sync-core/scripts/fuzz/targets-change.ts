import { errorOr, refusedWhen, type Target } from "./target"

/** A change's signature check, from the verifier's inputs: a change signed by one writer (ADR 0003, decision 4). */
const CHANGE_FIELDS = ["spaceId", "author", "epoch", "logHead", "blindId", "ciphertext", "cause"]

const changeVerify: Target = {
	name: "change-verify",
	op: "change-verify",
	spec: {
		leaves: {
			publicKeyHex: "hex32",
			signatureHex: "hex64",
			spaceId: "hex16",
			author: "text",
			epoch: "int",
			logHead: "hex32",
			blindId: "hex16",
			ciphertext: "hex sealed",
			cause: "cause",
		},
		params: ["publicKeyHex", "signatureHex", ...CHANGE_FIELDS],
		bound: ["publicKeyHex", "signatureHex", ...CHANGE_FIELDS],
	},
	candidates: (v) => [
		...v.cases("change.json", "change-verify").map((c) => ({ name: c.name, input: c.inputs })),
		...v
			.cases("change.json", "change-sign")
			.filter((c) => typeof c.outputs["signatureHex"] === "string")
			.map((c) => ({
				name: c.name,
				input: {
					...Object.fromEntries(Object.entries(c.inputs).filter(([key]) => key !== "authorSeed")),
					publicKeyHex: c.outputs["publicKeyHex"],
					signatureHex: c.outputs["signatureHex"],
				},
			})),
	],
	refused: errorOr("verifies", false),
	costly: true,
}

const BUNDLE_LEAVES: Record<string, string> = {
	"signed.version": "int",
	"signed.suite": "int",
	"signed.accountId": "text",
	"signed.publicKeys.x25519": "hex32",
	"signed.publicKeys.ed25519": "hex32",
	"signed.encryptedIdentity": "hex sealed",
	"signed.wraps[*].salt": "hex16",
	"signed.wraps[*].sealed": "hex sealed",
	"signed.wraps[*].kitId": "text",
	"signed.wraps[*].kind": "text",
	"signed.wraps[*].argon2.m": "int",
	"signed.wraps[*].argon2.t": "int",
	"signed.wraps[*].argon2.p": "int",
	"signed.signature": "hex64",
}

/** The signed key bundle, verified for the account it was written for and the key the device trusts (ADR 0003, decision 5). */
const bundleVerify: Target = {
	name: "bundle-verify",
	op: "bundle-verify",
	spec: {
		json: ["signed"],
		leaves: BUNDLE_LEAVES,
		bound: [
			"signed.version",
			"signed.suite",
			"signed.accountId",
			"signed.publicKeys",
			"signed.encryptedIdentity",
			"signed.wraps",
			"signed.signature",
		],
	},
	candidates: (v) =>
		v.cases("bundle.json", "bundle").map((c) => {
			const signed = c.outputs["signed"] as { publicKeys: { ed25519: string } }
			return {
				name: c.name,
				input: {
					signed,
					trustedSigningKey: signed.publicKeys.ed25519,
					accountId: c.inputs["accountId"],
					lastSeenVersion: 1,
				},
			}
		}),
	refused: errorOr("verifies", false),
	costly: true,
}

const signature: Target = {
	name: "signature",
	op: "signature",
	spec: {
		params: ["publicKey", "message", "signature"],
		leaves: { publicKey: "hex32", message: "hex", signature: "hex64" },
		bound: ["publicKey", "message", "signature"],
	},
	candidates: (v) =>
		v.cases("signatures.json", "signature").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedWhen("strict", false),
}

export const CHANGE_TARGETS: Target[] = [changeVerify, bundleVerify, signature]
