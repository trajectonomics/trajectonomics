import {
	type Argon2Params,
	concat,
	fromHex,
	type JsonObject,
	type Random,
	sha256,
	toHex,
	u32be,
	utf8,
} from "../../src/index"

export { stateOf, text } from "./decode"

export type Inputs = Record<string, unknown>
export type Handler = (inputs: Inputs) => Promise<JsonObject> | JsonObject
export type VectorCase = {
	readonly name: string
	readonly op: string
	readonly inputs: JsonObject
	readonly outputs: JsonObject
	readonly note?: string
}
export type VectorFile = { readonly note: string; readonly cases: VectorCase[] }

/** A random source over a fixed hex stream that records whether every byte was consumed. */
export function streamOf(hex: string): {
	readonly random: Random
	readonly assertUsed: () => void
} {
	const bytes = fromHex(hex)
	let offset = 0
	return {
		random: (length: number): Uint8Array => {
			if (offset + length > bytes.length) throw new Error(`random stream exhausted at ${offset}`)
			const out = bytes.slice(offset, offset + length)
			offset += length
			return out
		},
		assertUsed: (): void => {
			if (offset !== bytes.length)
				throw new Error(`random stream has ${bytes.length - offset} unused bytes`)
		},
	}
}

/** Deterministic bytes for a fixed input: labelled SHA-256 blocks, so a vector's inputs are readable. */
export function fixed(label: string, length: number): Uint8Array {
	const out = new Uint8Array(length)
	for (let block = 0; block * 32 < length; block++) {
		out.set(sha256(concat(utf8(label), u32be(block))).slice(0, length - block * 32), block * 32)
	}
	return out
}

export const fixedHex = (label: string, length: number): string => toHex(fixed(label, length))

export function str(inputs: Inputs, name: string): string {
	const value = inputs[name]
	if (typeof value !== "string") throw new Error(`input "${name}" must be a string`)
	return value
}

export function num(inputs: Inputs, name: string): number {
	const value = inputs[name]
	if (typeof value !== "number") throw new Error(`input "${name}" must be a number`)
	return value
}

export const bytesOf = (inputs: Inputs, name: string): Uint8Array => fromHex(str(inputs, name))

export function paramsOf(inputs: Inputs): Argon2Params {
	return { m: num(inputs, "m"), t: num(inputs, "t"), p: num(inputs, "p") }
}

export const asJson = (value: unknown): JsonObject => value as JsonObject

export function flipLastByte(hex: string): string {
	const bytes = fromHex(hex)
	bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1
	return toHex(bytes)
}

/** L, the order of the prime subgroup, little-endian. */
const ORDER_LE = "edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010"

/** S + L for a 32-byte little-endian S, truncated to 32 bytes (the result is non-canonical, below 2^254). */
export function addOrderLE(sHex: string): string {
	const order = fromHex(ORDER_LE)
	const s = fromHex(sHex)
	const out = new Uint8Array(33)
	let carry = 0
	for (let i = 0; i < 33; i++) {
		const sum = (s[i] ?? 0) + (order[i] ?? 0) + carry
		out[i] = sum & 0xff
		carry = sum >> 8
	}
	return toHex(out.slice(0, 32))
}
