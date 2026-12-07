import { isObj, type OpFn } from "./ops-types"

const GROWN_LENGTH = 2049
/** Grown arrays stay within this many JSON nodes, so a deep element cannot make one mutant a ten-million-node input. */
const GROWTH_NODE_BUDGET = 200_000

/** The JSON nodes in a value, counted up to `limit`, with an explicit stack so depth cannot overflow. */
function nodesOf(value: unknown, limit: number): number {
	let count = 0
	const pending: unknown[] = [value]
	while (pending.length > 0 && count < limit) {
		count++
		for (const child of childrenOf(pending.pop())) pending.push(child)
	}
	return count
}

function childrenOf(item: unknown): unknown[] {
	if (Array.isArray(item)) return item
	return isObj(item) ? Object.values(item) : []
}

function growthFits(value: unknown[]): boolean {
	const nodes = value.reduce<number>((sum, item) => sum + nodesOf(item, GROWTH_NODE_BUDGET), 0)
	return nodes * (GROWN_LENGTH / value.length) <= GROWTH_NODE_BUDGET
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
