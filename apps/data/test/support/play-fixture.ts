import { OPENJOT_PACKAGE } from "../../src/core/play-installs"

export const PLAY_HEADER =
	"Date,Package name,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Total User Installs,Daily User Installs,Daily User Uninstalls,Active Device Installs,Install events,Update events,Uninstall events"

/** Synthetic bucket placeholder, hand-written; never a real bucket name. */
export const PLAY_BUCKET = "synthetic-play-bucket"

/** Synthetic Play report days before `NOW_MS`; hand-written and never from a real file. */
export const PLAY_INSTALLS_DAYS: readonly (readonly [string, number])[] = [
	["2026-11-23", 3],
	["2026-11-24", 5],
]

/** Encodes a synthetic UTF-16 LE report with BOM for Play tests. */
export function playCsvBytes(
	rows: readonly (readonly [string, number])[],
	header = PLAY_HEADER,
): Uint8Array<ArrayBuffer> {
	const lines = [
		header,
		...rows.map(([day, active]) => `${day},${OPENJOT_PACKAGE},0,0,0,0,0,0,${active},0,0,0`),
	]
	const text = `${lines.join("\n")}\n`
	const out = new Uint8Array(new ArrayBuffer(2 + text.length * 2))
	out[0] = 0xff
	out[1] = 0xfe
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index)
		out[2 + index * 2] = code & 0xff
		out[3 + index * 2] = code >> 8
	}
	return out
}

function derToPem(der: ArrayBuffer): string {
	const bytes = new Uint8Array(der)
	let binary = ""
	for (const byte of bytes) binary += String.fromCharCode(byte)
	const b64 = btoa(binary)
	const lines = b64.match(/.{1,64}/g) ?? []
	return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`
}

/** Generates a synthetic RSA service-account JSON key at test runtime; never a real key. */
export async function syntheticPlaySaKey(): Promise<string> {
	const generated = await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	)
	if (!("privateKey" in generated)) throw new Error("expected an RSA key pair")
	const pkcs8 = await crypto.subtle.exportKey("pkcs8", generated.privateKey)
	if (!(pkcs8 instanceof ArrayBuffer)) throw new Error("expected PKCS#8 DER bytes")
	return JSON.stringify({
		client_email: "synthetic-play@example.invalid",
		private_key: derToPem(pkcs8),
		private_key_id: "synthetic-play-kid-1",
	})
}

/** One synthetic RSA key shared across tests in this process. */
export const PLAY_SA_KEY: string = await syntheticPlaySaKey()
