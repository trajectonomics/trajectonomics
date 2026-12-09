import { ed25519PublicKey, fromHex, toBase64url, toHex } from "../../src/index"
import { fixedHex, type VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"

/** Fixed inputs: the kit key and id, and the owner, holder and challenge a kit redemption signs over (ADR 0012, decision 4). */
const KIT_KEY = fixedHex("kit key", 32)
const KIT_ID = fixedHex("kit id", 16)
const OTHER_KIT_ID = fixedHex("other kit id", 16)
const OWNER = "acc-ana"
const HOLDER = "acc-bo"
const CHALLENGE_ID = fixedHex("challenge id", 16)
const NONCE = fixedHex("challenge nonce", 32)
const OTHER_NONCE = fixedHex("other challenge nonce", 32)
const SPACE_ID = fixedHex("space id", 16)
const NEW_SEED = fixedHex("new ed25519 seed", 32)
const NEW_PUBLIC = toHex(ed25519PublicKey(fromHex(NEW_SEED)))
const NEW_X25519 = fixedHex("new x25519", 32)
const UNRELATED_KEY = fixedHex("unrelated key", 32)

const CHALLENGE = {
	owner: OWNER,
	kitId: KIT_ID,
	holder: HOLDER,
	challengeId: CHALLENGE_ID,
	nonce: NONCE,
}

/** A kit link as the printed sheet writes it, with the key in base64url. */
const LINK_DEFAULT = `trajectonomics-kit:v1?a=${OWNER}&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}`

/** The kit sign-in key, the signed challenge, the printed link and the non-owned key-change request (ADR 0012, decisions 3 to 5). */
export async function kitFile(): Promise<VectorFile> {
	const derived = await runCase("kit-auth-derive", { kitKey: KIT_KEY })
	const signature = String((await runCase("kit-challenge-sign", { kitKey: KIT_KEY, ...CHALLENGE }))["signature"])
	const verify = { publicKey: String(derived["publicKey"]), signature, ...CHALLENGE }
	const requestSignature = String(
		(
			await runCase("key-change-request-sign", {
				ed25519Seed: NEW_SEED,
				spaceId: SPACE_ID,
				accountId: HOLDER,
				x25519: NEW_X25519,
				ed25519: NEW_PUBLIC,
			})
		)["signature"],
	)
	const request = {
		spaceId: SPACE_ID,
		accountId: HOLDER,
		x25519: NEW_X25519,
		ed25519: NEW_PUBLIC,
		signature: requestSignature,
	}
	const cases = await casesOf([
		[
			"kit-auth: the sign-in seed and public key",
			"kit-auth-derive",
			{ kitKey: KIT_KEY },
			"ADR 0012, decision 3: seed = HKDF-SHA256(kit key, empty salt, kit auth label).",
		],
		[
			"kit-challenge: the signed message layout",
			"kit-challenge-message",
			CHALLENGE,
			"The kit auth label, then owner, kit id, holder and challenge id each u16be-prefixed, then the 32-byte nonce.",
		],
		[
			"kit-challenge: a signature over the challenge",
			"kit-challenge-sign",
			{ kitKey: KIT_KEY, ...CHALLENGE },
			"A 64-byte strict Ed25519 signature from the kit's sign-in seed.",
		],
		[
			"kit-challenge: a valid signature verifies",
			"kit-challenge-verify",
			verify,
			"The signature checks under the derived public key.",
		],
		[
			"kit-challenge: a different owner is refused",
			"kit-challenge-verify",
			{ ...verify, owner: "acc-cy" },
			"The owner is signed over.",
		],
		[
			"kit-challenge: a different holder is refused",
			"kit-challenge-verify",
			{ ...verify, holder: "acc-cy" },
			"The holder is signed over.",
		],
		[
			"kit-challenge: a different nonce is refused",
			"kit-challenge-verify",
			{ ...verify, nonce: OTHER_NONCE },
			"The nonce is signed over.",
		],
		[
			"kit-challenge: a different kit id is refused",
			"kit-challenge-verify",
			{ ...verify, kitId: OTHER_KIT_ID },
			"The kit id is signed over.",
		],
		[
			"kit-challenge: a tampered signature is refused",
			"kit-challenge-verify",
			{ ...verify, signature: flipLastByte(signature) },
			"One flipped byte in S fails strict verification.",
		],
		[
			"kit-challenge: another kit's key is refused",
			"kit-challenge-verify",
			{ ...verify, publicKey: NEW_PUBLIC },
			"A signature made from one kit key does not verify under another's public key.",
		],
		[
			"kit-link: the default relay is not written",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY },
			"ADR 0012, decision 3: the link names no relay for the default one.",
		],
		[
			"kit-link: a custom relay is written",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY, relay: "https://relay.example.org" },
			"r is appended only for a non-default relay.",
		],
		[
			"kit-link: an uppercase kit id is refused",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID.toUpperCase(), kitKey: KIT_KEY },
			"A kit id is 32 lowercase hex characters.",
		],
		[
			"kit-link: a relay with a trailing slash is refused",
			"kit-link-format",
			{ owner: OWNER, kitId: KIT_ID, kitKey: KIT_KEY, relay: "https://relay.example.org/" },
			"A relay is a canonical origin.",
		],
		[
			"kit-link: a default-relay link parses",
			"kit-link-parse",
			{ link: LINK_DEFAULT },
			"A link with no r names the default relay, so the parse has no relay field.",
		],
		[
			"kit-link: a custom-relay link parses",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&r=https%3A%2F%2Frelay.example.org` },
			"r is percent-decoded once to the relay origin.",
		],
		[
			"kit-link: an unknown key is refused",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&x=1` },
			"Only a, i, k and r are allowed.",
		],
		[
			"kit-link: a link missing its key is refused",
			"kit-link-parse",
			{ link: `trajectonomics-kit:v1?a=${OWNER}&i=${KIT_ID}` },
			"a, i and k are each required.",
		],
		[
			"kit-link: a link with the wrong prefix is refused",
			"kit-link-parse",
			{ link: `https://trajectonomics.com/join?a=${OWNER}&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}` },
			"A kit link starts with the kit prefix.",
		],
		[
			"kit-link: an r that names the default relay is refused",
			"kit-link-parse",
			{ link: `${LINK_DEFAULT}&r=https%3A%2F%2Fsync.trajectonomics.com` },
			"The default relay is never written out, so it is never read in.",
		],
		[
			"kit-link: a non-canonical percent escape is refused",
			"kit-link-parse",
			{ link: `trajectonomics-kit:v1?a=acc%2Dana&i=${KIT_ID}&k=${toBase64url(fromHex(KIT_KEY))}` },
			"a is decoded once and must be the spelling encodeURIComponent gives.",
		],
		[
			"key-change-request: the signed message layout",
			"key-change-request-message",
			{ spaceId: SPACE_ID, accountId: HOLDER, x25519: NEW_X25519, ed25519: NEW_PUBLIC },
			"The label, the 16-byte space id, the u16be-prefixed account id, then the new X25519 and Ed25519 keys.",
		],
		[
			"key-change-request: a request signed with the new key",
			"key-change-request-sign",
			{ ed25519Seed: NEW_SEED, spaceId: SPACE_ID, accountId: HOLDER, x25519: NEW_X25519, ed25519: NEW_PUBLIC },
			"Signed by the member's new Ed25519 seed.",
		],
		[
			"key-change-request: a valid request verifies",
			"key-change-request-verify",
			request,
			"The signature checks under the request's own Ed25519 key.",
		],
		[
			"key-change-request: a different account is refused",
			"key-change-request-verify",
			{ ...request, accountId: "acc-cy" },
			"The account id is signed over.",
		],
		[
			"key-change-request: a different space is refused",
			"key-change-request-verify",
			{ ...request, spaceId: OTHER_KIT_ID },
			"The space id is signed over.",
		],
		[
			"key-change-request: a different X25519 key is refused",
			"key-change-request-verify",
			{ ...request, x25519: UNRELATED_KEY },
			"The X25519 key is signed over, so a swapped encryption key is refused.",
		],
		[
			"key-change-request: a request whose key is not the seed's is refused",
			"key-change-request-sign",
			{ ed25519Seed: NEW_SEED, spaceId: SPACE_ID, accountId: HOLDER, x25519: NEW_X25519, ed25519: UNRELATED_KEY },
			"The Ed25519 key in the request must be the seed's public key.",
		],
	])
	return {
		note: "Emergency kit wire rules (ADR 0012, decisions 3 to 5): the kit sign-in key, the signed challenge, the kit link, and the non-owned space key-change request. A bad link or signature gives its code; a valid one gives true.",
		cases,
	}
}

/** The signature with its last byte changed, so it is well-formed hex of the same length but not the same signature. */
function flipLastByte(hex: string): string {
	const last = hex.slice(-2) === "00" ? "01" : "00"
	return `${hex.slice(0, -2)}${last}`
}
