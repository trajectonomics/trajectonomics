import type { Rng } from "./prng"

/** A byte operator: the decoded bytes in, the mutated bytes out (or `undefined` when it does not apply). */
export type ByteOp = (bytes: Uint8Array, rng: Rng) => Uint8Array | undefined

function withByte(bytes: Uint8Array, index: number, change: (value: number) => number): Uint8Array {
	const out = bytes.slice()
	out[index] = change(out[index] ?? 0) & 0xff
	return out
}

function splice(bytes: Uint8Array, start: number, removed: number, insert: Uint8Array): Uint8Array {
	const tail = bytes.subarray(start + removed)
	const out = new Uint8Array(start + insert.length + tail.length)
	out.set(bytes.subarray(0, start), 0)
	out.set(insert, start)
	out.set(tail, start + insert.length)
	return out
}

function randomBytes(length: number, rng: Rng): Uint8Array {
	return Uint8Array.from({ length }, () => rng.byte())
}

/** Byte operators on a hex or base64url leaf. The suite operator applies only to sealed leaves. */
export const BYTE_OPS: Readonly<Record<string, ByteOp>> = {
	"flip-bit": (bytes, rng) =>
		bytes.length === 0
			? undefined
			: withByte(bytes, rng.int(bytes.length), (value) => value ^ (1 << rng.int(8))),
	"set-byte": (bytes, rng) =>
		bytes.length === 0
			? undefined
			: withByte(bytes, rng.int(bytes.length), () =>
					rng.pick([0x00, 0x7f, 0x80, 0xff, rng.byte()]),
				),
	"insert-byte": (bytes, rng) => splice(bytes, rng.int(bytes.length + 1), 0, randomBytes(1, rng)),
	"delete-byte": (bytes, rng) =>
		bytes.length === 0 ? undefined : splice(bytes, rng.int(bytes.length), 1, new Uint8Array()),
	truncate: (bytes, rng) =>
		bytes.length === 0
			? undefined
			: bytes.slice(0, rng.chance(0.5) ? bytes.length - 1 : rng.int(bytes.length)),
	extend: (bytes, rng) => {
		const extra = rng.chance(0.5) ? 1 : 1 + rng.int(64)
		return splice(bytes, bytes.length, 0, randomBytes(extra, rng))
	},
	resize: (bytes, rng) => {
		const target = rng.pick([0, 1, bytes.length - 1, bytes.length + 1, 2 * bytes.length, 65536])
		if (target < 0 || target === bytes.length) return undefined
		const out = new Uint8Array(target)
		out.set(bytes.subarray(0, Math.min(bytes.length, target)))
		return out
	},
	"zero-fill": (bytes) => (bytes.length === 0 ? undefined : new Uint8Array(bytes.length)),
	"suite-byte": (bytes, rng) =>
		bytes.length === 0 ? undefined : withByte(bytes, 0, () => rng.pick([0x00, 0x02, 0x7f, 0xff])),
}
