import { isObj, type OpFn } from "./ops-types"

const GROWN_LENGTH = 2049
/** Grown arrays stay within this many JSON nodes, so a deep element cannot make one mutant a ten-million-node input. */
const GROWTH_NODE_BUDGET = 200_000
/** Grown arrays also stay within this many string characters, so a big string cannot make one mutant slow. */
const GROWTH_CHAR_BUDGET = 8_000_000

type Size = { readonly nodes: number; readonly chars: number }

/** The JSON nodes and string characters in a value, counted up to `limit` nodes, with an explicit stack so depth cannot overflow. */
function sizeOf(value: unknown, limit: number): Size {
	let nodes = 0
	let chars = 0
	const pending: unknown[] = [value]
	while (pending.length > 0 && nodes < limit) {
		const item = pending.pop()
		nodes++
		if (typeof item === "string") chars += item.length
		for (const child of childrenOf(item)) pending.push(child)
	}
	return { nodes, chars }
}

function childrenOf(item: unknown): unknown[] {
	if (Array.isArray(item)) return item
	return isObj(item) ? Object.values(item) : []
}

/** The characters of the grown array: each element's string length, repeated as the grow operator repeats it. */
function charsAfterGrowth(chars: readonly number[]): number {
	let total = 0
	for (let k = 0; k < GROWN_LENGTH; k++) total += chars[k % chars.length] ?? 0
	return total
}

function growthFits(value: unknown[]): boolean {
	const sizes = value.map((item) => sizeOf(item, GROWTH_NODE_BUDGET))
	const nodes = sizes.reduce((sum, size) => sum + size.nodes, 0)
	if (nodes * (GROWN_LENGTH / value.length) > GROWTH_NODE_BUDGET) return false
	return charsAfterGrowth(sizes.map((size) => size.chars)) <= GROWTH_CHAR_BUDGET
}

/** Array operators, under a json root or on a structural array: each keeps the elements' own shape. */
export const ARRAY_OPS: Readonly<Record<string, OpFn>> = {
	"arr-dup": ({ value, rng }) => {
		if (!Array.isArray(value) || value.length === 0) return undefined
		const copy = structuredClone(value[rng.int(value.length)])
		value.splice(rng.int(value.length + 1), 0, copy)
		return { set: value }
	},
	"arr-remove": ({ value, rng }) => {
		if (!Array.isArray(value) || value.length === 0) return undefined
		value.splice(rng.int(value.length), 1)
		return { set: value }
	},
	"arr-swap": ({ value, rng }) => {
		if (!Array.isArray(value) || value.length < 2) return undefined
		const i = rng.int(value.length)
		const j = rng.int(value.length)
		if (i === j) return undefined
		;[value[i], value[j]] = [value[j], value[i]]
		return { set: value }
	},
	"arr-grow": ({ value }) => {
		if (!Array.isArray(value) || value.length === 0 || value.length >= GROWN_LENGTH) {
			return undefined
		}
		if (!growthFits(value)) return undefined
		const source = value
		return {
			set: Array.from({ length: GROWN_LENGTH }, (_, k) =>
				structuredClone(source[k % source.length]),
			),
		}
	},
}
