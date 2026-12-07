import { changeMessage, ed25519PublicKey, signChange, toHex, verifyChange } from "../../src/index"
import { bytesOf, type Handler, type Inputs, num, str } from "./helpers"

type Change = Parameters<typeof changeMessage>[0]

/** A change's signed fields, with its cause when the inputs name one. */
function changeInputs(inputs: Inputs): Change {
	const cause = causeIn(inputs)
	return {
		spaceId: bytesOf(inputs, "spaceId"),
		author: str(inputs, "author"),
		epoch: num(inputs, "epoch"),
		logHead: bytesOf(inputs, "logHead"),
		blindId: bytesOf(inputs, "blindId"),
		ciphertext: bytesOf(inputs, "ciphertext"),
		...(cause === undefined ? {} : { cause }),
	}
}

function causeIn(inputs: Inputs): number | "restore" | undefined {
	const value = inputs["cause"]
	return value === undefined || value === "restore" ? value : num(inputs, "cause")
}

/** The change signature, with the cause it covers (ADR 0003, decision 4). */
export const CHANGE_OPS: Record<string, Handler> = {
	"change-sign": (inputs) => {
		const seed = bytesOf(inputs, "authorSeed")
		const change = changeInputs(inputs)
		return {
			changeMessageHex: toHex(changeMessage(change)),
			publicKeyHex: toHex(ed25519PublicKey(seed)),
			signatureHex: toHex(signChange({ ed25519Seed: seed, ...change })),
		}
	},
	"change-verify": (inputs) => ({
		verifies: verifyChange({
			publicKey: bytesOf(inputs, "publicKeyHex"),
			signature: bytesOf(inputs, "signatureHex"),
			...changeInputs(inputs),
		}),
	}),
}
