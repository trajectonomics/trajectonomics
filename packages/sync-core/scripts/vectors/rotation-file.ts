import { ed25519PublicKey, fromHex, toHex } from "../../src/index"
import { fixedHex, type VectorFile } from "./helpers"
import { casesOf, runCase } from "./ops"

/** Fixed inputs for a signed bundle during a forced rotation (ADR 0012, decision 5). */
const SEED = fixedHex("rotation signing seed", 32)
const X25519 = fixedHex("rotation x25519", 32)
const ENCRYPTED = fixedHex("rotation encrypted identity", 80)
const PREVIOUS = fixedHex("rotation previous identity", 80)
const ACCOUNT = "acc-ana"
const TRUSTED = toHex(ed25519PublicKey(fromHex(SEED)))

const BASE = {
	ed25519Seed: SEED,
	x25519: X25519,
	accountId: ACCOUNT,
	version: 2,
	encryptedIdentity: ENCRYPTED,
}

/** A signed bundle with `previousEncryptedIdentity`, and the same bundle without it (ADR 0012, decision 5). */
export async function rotationFile(): Promise<VectorFile> {
	const withPrevious = await runCase("bundle-signed-previous", {
		...BASE,
		previousEncryptedIdentity: PREVIOUS,
	})
	const signed = withPrevious["signed"] as Record<string, unknown>
	const verify = { trustedSigningKey: TRUSTED, accountId: ACCOUNT, lastSeenVersion: 1 }
	const cases = await casesOf([
		[
			"bundle: a bundle without previousEncryptedIdentity keeps its signed bytes",
			"bundle-signed-previous",
			BASE,
			"Omitting the field signs exactly the bytes a bundle signed before ADR 0012.",
		],
		[
			"bundle: a bundle with previousEncryptedIdentity verifies",
			"bundle-signed-previous",
			{ ...BASE, previousEncryptedIdentity: PREVIOUS },
			"The field is covered by the signature when present.",
		],
		[
			"bundle: an uppercase previousEncryptedIdentity is refused",
			"bundle-verify",
			{
				...verify,
				signed: await signedWith({ previousEncryptedIdentity: PREVIOUS.toUpperCase() }),
			},
			"The field is lowercase hex, so an uppercase spelling is refused even when it is signed.",
		],
		[
			"bundle: an empty previousEncryptedIdentity is refused",
			"bundle-verify",
			{ ...verify, signed: await signedWith({ previousEncryptedIdentity: "" }) },
			"An empty field is not a sealed identity.",
		],
		[
			"bundle: a previousEncryptedIdentity that is not hex is refused",
			"bundle-verify",
			{
				...verify,
				signed: await signedWith({ previousEncryptedIdentity: `zz${PREVIOUS.slice(2)}` }),
			},
			"The field must be hex.",
		],
		[
			"bundle: a changed previousEncryptedIdentity fails the signature",
			"bundle-verify",
			{
				...verify,
				signed: { ...signed, previousEncryptedIdentity: fixedHex("swapped previous", 80) },
			},
			"Changing a signed field after signing breaks the signature.",
		],
		[
			"bundle: a previousEncryptedIdentity that is dropped fails the signature",
			"bundle-verify",
			{ ...verify, signed: withoutField(signed, "previousEncryptedIdentity") },
			"Dropping a signed field after signing breaks the signature.",
		],
	])
	return {
		note: "A key bundle during forced rotation (ADR 0012, decision 5): previousEncryptedIdentity is signed when present and omitted otherwise, so bundles without it keep their bytes.",
		cases,
	}
}

async function signedWith(extra: Record<string, string>): Promise<Record<string, unknown>> {
	const result = await runCase("bundle-signed-previous", { ...BASE, ...extra })
	return result["signed"] as Record<string, unknown>
}

function withoutField(object: Record<string, unknown>, field: string): Record<string, unknown> {
	return Object.fromEntries(Object.entries(object).filter(([key]) => key !== field))
}
