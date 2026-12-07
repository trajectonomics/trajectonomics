import { decodeStrict, encodeAs } from "./codec"
import { ARRAY_OPS } from "./ops-array"
import { BYTE_OPS, type ByteOp } from "./ops-bytes"
import { OBJECT_OPS } from "./ops-object"
import { SHAPE_OPS } from "./ops-shape"
import { INT_OPS, TEXT_LEVEL_OPS, TEXT_OPS, type TextOp } from "./ops-text"
import type { OpFn } from "./ops-types"
import type { Rng } from "./prng"

const byteOp =
	(fn: ByteOp): OpFn =>
	({ value, rng, encoding }) => {
		if (typeof value !== "string" || encoding === undefined) return undefined
		const bytes = decodeStrict(value, encoding)
		const out = bytes === undefined ? undefined : fn(bytes, rng)
		return out === undefined ? undefined : { set: encodeAs(out, encoding) }
	}

const textOp =
	(fn: TextOp): OpFn =>
	({ value, rng }) => {
		if (typeof value !== "string") return undefined
		const out = fn(value, rng)
		return out === undefined ? undefined : { set: out }
	}

const intOp =
	(fn: (value: number, rng: Rng) => number): OpFn =>
	({ value, rng }) =>
		typeof value === "number" ? { set: fn(value, rng) } : undefined

const CAUSE_OPS: Readonly<Record<string, OpFn>> = {
	"add-u32": ({ rng }) => ({ set: rng.int(2 ** 32) }),
	"cause-restore": () => ({ set: "restore" }),
	"cause-remove": () => ({ remove: true }),
}

const LEAF_OPS: Readonly<Record<string, OpFn>> = {
	"bool-negate": ({ value }) => (typeof value === "boolean" ? { set: !value } : undefined),
}

const ALL_OPS: Readonly<Record<string, OpFn>> = {
	...Object.fromEntries(Object.entries(BYTE_OPS).map(([name, fn]) => [name, byteOp(fn)])),
	...Object.fromEntries(Object.entries(TEXT_OPS).map(([name, fn]) => [name, textOp(fn)])),
	...Object.fromEntries(Object.entries(TEXT_LEVEL_OPS).map(([name, fn]) => [name, textOp(fn)])),
	...Object.fromEntries(Object.entries(INT_OPS).map(([name, fn]) => [name, intOp(fn)])),
	...CAUSE_OPS,
	...LEAF_OPS,
	...OBJECT_OPS,
	...ARRAY_OPS,
	...SHAPE_OPS,
}

/** The operator a name refers to. Weights only ever name operators in this table. */
export function opNamed(name: string): OpFn {
	const op = ALL_OPS[name]
	if (op === undefined) throw new Error(`no operator named ${name}`)
	return op
}
