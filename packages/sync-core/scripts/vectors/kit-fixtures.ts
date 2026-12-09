import { ed25519PublicKey, fromHex, toBase64url, toHex } from "../../src/index"
import { fixedHex } from "./helpers"

export const KIT_KEY = fixedHex("kit key", 32)
export const KIT_ID = fixedHex("kit id", 16)
export const OTHER_KIT_ID = fixedHex("other kit id", 16)
export const OWNER = "acc-ana"
export const HOLDER = "acc-bo"
export const CHALLENGE_ID = fixedHex("challenge id", 16)
export const NONCE = fixedHex("challenge nonce", 32)
export const OTHER_NONCE = fixedHex("other challenge nonce", 32)
export const SPACE_ID = fixedHex("space id", 16)
export const NEW_SEED = fixedHex("new ed25519 seed", 32)
export const NEW_PUBLIC = toHex(ed25519PublicKey(fromHex(NEW_SEED)))
export const NEW_X25519 = fixedHex("new x25519", 32)
export const UNRELATED_KEY = fixedHex("unrelated key", 32)
export const CHALLENGE = {
	owner: OWNER,
	kitId: KIT_ID,
	holder: HOLDER,
	challengeId: CHALLENGE_ID,
	nonce: NONCE,
}
export const LINK_DEFAULT = `trajectonomics-kit:v1?a=${OWNER}&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}`
