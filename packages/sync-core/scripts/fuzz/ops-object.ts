import { isObj, type OpFn, setOwn } from "./ops-types"
import type { Rng } from "./prng"

const ADDED_KEYS = ["x-fuzz", "Signature", "signature "]
const SCALARS = (rng: Rng): unknown[] => [rng.int(1000), "fuzz", true, false, null]

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
	const out = items.slice()
	for (let i = out.length - 1; i > 0; i--) {
		const j = rng.int(i + 1)
		const swap = out[i] as T
		out[i] = out[j] as T
		out[j] = swap
	}
	return out
}

/** Rebuilds the object's text with one key repeated, then parses it: the duplicate sits before or after the original. */
function duplicateKey(
	value: Record<string, unknown>,
	rng: Rng,
): Record<string, unknown> | undefined {
	const entries = Object.entries(value)
	if (entries.length === 0) return undefined
	const index = rng.int(entries.length)
	const [key] = entries[index] as [string, unknown]
	const other = rng.pick(SCALARS(rng))
	const parts = entries.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`)
	const dup = `${JSON.stringify(key)}:${JSON.stringify(other)}`
	parts.splice(rng.chance(0.5) ? index : index + 1, 0, dup)
	return JSON.parse(`{${parts.join(",")}}`) as Record<string, unknown>
}

/** Object operators under a json root. Reordering keeps the value, so it is an equivalent mutant. */
export const OBJECT_OPS: Readonly<Record<string, OpFn>> = {
	"obj-reorder": ({ value, rng }) => {
		if (!isObj(value) || Object.keys(value).length < 2) return undefined
		return { set: Object.fromEntries(shuffled(Object.entries(value), rng)) }
	},
	"obj-delete": ({ value, rng }) => {
		if (!isObj(value) || Object.keys(value).length === 0) return undefined
		Reflect.deleteProperty(value, rng.pick(Object.keys(value)))
		return { set: value }
	},
	"obj-add": ({ value, rng }) => {
		if (!isObj(value)) return undefined
		setOwn(value, rng.pick(ADDED_KEYS), rng.pick(SCALARS(rng)))
		return { set: value }
	},
	"obj-duplicate": ({ value, rng }) => {
		if (!isObj(value)) return undefined
		const copy = duplicateKey(value, rng)
		return copy === undefined ? undefined : { set: copy }
	},
	"obj-swap": ({ value, rng }) => {
		if (!isObj(value) || Object.keys(value).length < 2) return undefined
		const [a, b] = shuffled(Object.keys(value), rng)
		const va = value[a as string]
		setOwn(value, a as string, value[b as string])
		setOwn(value, b as string, va)
		return { set: value }
	},
}
