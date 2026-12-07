import { mixedOrderSignature } from "./ed25519-mixed"
import { IDENTITY_POINT, RFC8032_PUBLIC, RFC8032_SIGNATURE } from "./fixtures"
import { addOrderLE, type VectorFile } from "./helpers"
import { casesOf } from "./ops"

/** Strict Ed25519 against the ZIP-215 mode: the cases where the two modes disagree. */
export async function signatureFiles(): Promise<Record<string, VectorFile>> {
	const signatureCases = await casesOf([
		[
			"RFC 8032 test 1 is accepted by both modes",
			"signature",
			{ publicKey: RFC8032_PUBLIC, message: "", signature: RFC8032_SIGNATURE },
		],
		[
			"ZIP-215 accepts a small-order A and R with S = 0; strict verification rejects it",
			"signature",
			{
				publicKey: IDENTITY_POINT,
				message: "00",
				signature: `${IDENTITY_POINT}${"00".repeat(32)}`,
			},
		],
		[
			"a non-canonical S (S + L) is rejected by strict verification",
			"signature",
			{
				publicKey: RFC8032_PUBLIC,
				message: "",
				signature: `${RFC8032_SIGNATURE.slice(0, 64)}${addOrderLE(RFC8032_SIGNATURE.slice(64))}`,
			},
		],
		[
			"a non-canonical public key encoding is rejected",
			"signature",
			{ publicKey: "ff".repeat(32), message: "", signature: RFC8032_SIGNATURE },
		],
		[
			"a mixed-order R is accepted by the cofactored check and refused by the cofactorless one",
			"signature",
			mixedOrderSignature(),
		],
	])
	return {
		"signatures.json": {
			note: "Strict Ed25519 (ADR 0003, decision 3) against noble's ZIP-215 mode. The small-order case is the one Chalkias, Garillot, Kondi and Nikolaenko describe in 'Taming the many EdDSAs' (2020), with A = R = the identity point and S = 0, and it appears in the ed25519 speccheck cases (C2SP). The mixed-order case is built by ed25519-mixed.ts: R has a torsion part, and the cofactored equation accepts it. Both were run through noble in this repository and give the results shown.",
			cases: signatureCases,
		},
	}
}
