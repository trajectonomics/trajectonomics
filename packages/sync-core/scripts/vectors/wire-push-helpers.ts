import { toBase64url } from "../../src/index"
import { fixed, type Inputs, type VectorCase } from "./helpers"
import { casesOf } from "./ops"

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

export const BLIND = toBase64url(fixed("blind id", 16))
export const SIGNATURE = toBase64url(fixed("signature", 64))
export const LOG_HEAD = toBase64url(fixed("log head", 32))

/** The smallest ciphertext a change may carry: 41 bytes (suite, nonce and tag). */
export const CIPHERTEXT_41 = toBase64url(fixed("ciphertext", 41))

/** A ciphertext of the limit, 65536 bytes: its base64url is 87382 characters, all "A", which decode to zeros. */
export const FILL_64K = { repeat: "A", count: 87382 }

/** The same text with its last character's low bit flipped: a non-zero padding bit, which is not canonical. */
export const nonCanonical = (text: string): string => {
	const value = ALPHABET.indexOf(text.charAt(text.length - 1))
	return text.slice(0, -1) + ALPHABET.charAt(value ^ 1)
}

/** A push change with every required field, the smallest ciphertext, and the overrides given. */
export function change(over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		blind_id: BLIND,
		base_seq: 0,
		epoch: 1,
		log_head: LOG_HEAD,
		ciphertext: CIPHERTEXT_41,
		signature: SIGNATURE,
		...over,
	}
}

/** A pulled change (ADR 0002, decision 5) with every required field, and the overrides given. */
export function pulled(seq: number, over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		seq,
		blind_id: BLIND,
		epoch: 1,
		author: "acc-ana",
		log_head: LOG_HEAD,
		ciphertext: CIPHERTEXT_41,
		signature: SIGNATURE,
		...over,
	}
}

/** The same object with one field left out, for a case that names a missing field. */
export function without(object: Record<string, unknown>, field: string): Record<string, unknown> {
	return Object.fromEntries(Object.entries(object).filter(([key]) => key !== field))
}

/** A run of `count` copies of a change, written as one descriptor. */
export const many = (
	count: number,
	over: Record<string, unknown> = {},
): Record<string, unknown> => ({
	repeat: change(over),
	count,
})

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
