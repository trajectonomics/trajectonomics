import { describe, expect, test } from "bun:test"
import { Chacha20Poly1305 } from "@hpke/chacha20poly1305"
import { CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from "@hpke/core"
import { fromHex, hpkeSeal, toHex } from "./index"

// RFC 9180 Appendix A.2.1: mode 0 (base), DHKEM(X25519, HKDF-SHA256), HKDF-SHA256 and
// ChaCha20-Poly1305. The values are copied from the RFC's text, and the first sequence is seq 0.
const info = fromHex("4f6465206f6e2061204772656369616e2055726e")
const ikmE = fromHex("909a9b35d3dc4713a5e72a4da274b55d3d3821a37e5d099e74a647db583a904b")
const pkRm = fromHex("4310ee97d88cc1f088a5576c77ab0cf5c3ac797f3d95139c6c84b5429c59662a")
const skRm = fromHex("8057991eef8f1f1af18f4a9491d16a1ce333f695d4db8e38da75975c4478e0fb")
const enc = "1afa08d3dec047a643885163f1180476fa7ddb54c6a8029ea33f95796bf2ac4a"
const plaintext = fromHex("4265617574792069732074727574682c20747275746820626561757479")
const aad = fromHex("436f756e742d30")
const ciphertext = fromHex(
	"1c5250d8034ec2b784ba2cfd69dbdb8af406cfe3ff938e131f0def8c8b60b4db21993c62ce81883d2dd1b51a28",
)

describe("HPKE against RFC 9180 Appendix A.2.1", () => {
	test("the ephemeral key derived from ikmE gives the RFC's enc", async () => {
		const sealed = await hpkeSeal({
			recipientPublicKey: pkRm,
			info,
			plaintext,
			random: () => ikmE,
		})
		expect(toHex(sealed.slice(1, 33))).toBe(enc)
	})

	test("the RFC's first ciphertext opens to its plaintext through CipherSuite, with the RFC's AAD", async () => {
		const kem = new DhkemX25519HkdfSha256()
		const suite = new CipherSuite({ kem, kdf: new HkdfSha256(), aead: new Chacha20Poly1305() })
		const recipientKey = await kem.deserializePrivateKey(skRm)
		const opened = await suite.open({ recipientKey, enc: fromHex(enc), info }, ciphertext, aad)
		expect(toHex(new Uint8Array(opened))).toBe(toHex(plaintext))
	})
})
