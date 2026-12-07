import { type Argon2Params, SUITE_1_ARGON2, toHex } from "../../src/index"
import { fixed } from "./helpers"

export const RFC8032_PUBLIC = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
export const RFC8032_SIGNATURE =
	"e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
export const IDENTITY_POINT = `01${"00".repeat(31)}`

export const SMALL: Argon2Params = { m: 8192, t: 1, p: 1 }
export const SUITE_1_PARAMS: Argon2Params = SUITE_1_ARGON2

/** A Thai word whose sara u (U+0E38) and tone mark (U+0E48) are typed in either order (ADR 0003, decision 7). */
export const THAI_SARA_U_FIRST = "\u0e01\u0e38\u0e48"
export const THAI_TONE_FIRST = "\u0e01\u0e48\u0e38"

/** The fixed inputs every vector is derived from. Changing one changes every vector that uses it. */
export const FIX = {
	accountId: "0190f5a0-0000-7000-8000-00000000a11c",
	password: "correct horse battery staple",
	recoveryKey: toHex(fixed("recovery key", 32)),
	kitKey: toHex(fixed("emergency kit key", 32)),
	kitId: "kit-2026-001",
	ark: toHex(fixed("account root key", 32)),
	spaceId: toHex(fixed("space id", 16)),
	spaceKey: toHex(fixed("space key", 32)),
	indexKey: toHex(fixed("index key", 32)),
	authorSeed: toHex(fixed("author identity seed", 32)),
	logHead: toHex(fixed("log head", 32)),
	recipientPrivate: toHex(fixed("recipient x25519 private key", 32)),
}
