import { fromHex, keyCommit, toHex } from "../../src/index"
import type { MainResult } from "./cases-main"
import { FIX } from "./fixtures"
import { runCase } from "./ops"

/** The values the record and envelope negatives are built from, all taken from the positive vectors. */
export async function negativeValues(main: MainResult) {
	const { recordOut, envelopeOut } = main
	const recordKeyHex = recordOut["recordKeyHex"] as string
	const recordCiphertext = recordOut["ciphertextHex"] as string
	const recordAadHex = recordOut["aadHex"] as string
	const recordBlind = recordOut["blindIdHex"] as string
	const recordBase = {
		spaceKey: FIX.spaceKey,
		indexKey: FIX.indexKey,
		spaceId: FIX.spaceId,
		epoch: 2,
	}
	const otherBlind = (
		await runCase("blind-id", { indexKey: FIX.indexKey, type: "account", id: "acct-other" })
	)["blindIdHex"] as string
	const envelopeHex = envelopeOut["envelopeHex"] as string
	const envelopeInfoHex = envelopeOut["infoHex"] as string
	const commitEpoch3 = toHex(
		keyCommit({
			spaceId: fromHex(FIX.spaceId),
			epoch: 3,
			spaceKey: fromHex(FIX.spaceKey),
			indexKey: fromHex(FIX.indexKey),
		}),
	)
	return {
		recordKeyHex,
		recordCiphertext,
		recordAadHex,
		recordBlind,
		recordBase,
		otherBlind,
		envelopeHex,
		envelopeInfoHex,
		commitEpoch3,
		envelopeOut,
	}
}
