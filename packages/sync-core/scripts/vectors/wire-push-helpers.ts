import { toBase64url } from "../../src/index"
import { fixed, type Inputs, type VectorCase } from "./helpers"
import { casesOf } from "./ops"

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

export const BLIND = toBase64url(fixed("blind id", 16))
export const SIGNATURE = toBase64url(fixed("signature", 64))

/** A ciphertext of 65536 bytes, which is the limit. */
export const FILL_64K = { fill: 65536 }

/** The same text with its last character's low bit flipped: a non-zero padding bit, which is not canonical. */
export const nonCanonical = (text: string): string => {
	const value = ALPHABET.indexOf(text.charAt(text.length - 1))
	return text.slice(0, -1) + ALPHABET.charAt(value ^ 1)
}

/** A push change with every required field, a one-byte ciphertext, and the overrides given. */
export function change(over: Record<string, unknown> = {}): Record<string, unknown> {
	return { blind_id: BLIND, base_seq: 0, epoch: 1, ciphertext: "AQ", signature: SIGNATURE, ...over }
}

export const many = (
	count: number,
	over: Record<string, unknown> = {},
): Record<string, unknown>[] => Array.from({ length: count }, () => change(over))

/** Turns each named push case into a vector case for the `wire-push` operation. */
export async function pushVectors(named: Array<[string, Inputs, string]>): Promise<VectorCase[]> {
	return casesOf(
		named.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-push",
			inputs,
			note,
		]),
	)
}
