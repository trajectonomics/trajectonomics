import { opNamed } from "./ops"
import { type Change, isObj, setOwn } from "./ops-types"
import { pathOf, type Seg } from "./paths"
import type { Rng } from "./prng"
import type { Site } from "./site-types"
import { weightsFor } from "./weights"

export type Mutant = { readonly input: unknown; readonly ops: readonly string[] }

const ATTEMPTS = 20

type Node = { readonly present: boolean; readonly value: unknown }

const isContainer = (value: unknown): boolean => Array.isArray(value) || isObj(value)

function childOf(parent: unknown, seg: Seg): Node | undefined {
	if (Array.isArray(parent) && typeof seg === "number") {
		return { present: seg < parent.length, value: parent[seg] }
	}
	if (isObj(parent) && typeof seg === "string") {
		return { present: Object.hasOwn(parent, seg), value: parent[seg] }
	}
	return undefined
}

/** The node at a path: `present` is false when the path ends at a key the value does not hold. */
function locate(root: unknown, segs: readonly Seg[]): Node | undefined {
	let value: unknown = root
	for (const [index, seg] of segs.entries()) {
		const child = childOf(value, seg)
		if (child === undefined) return undefined
		if (!child.present) return index === segs.length - 1 ? child : undefined
		value = child.value
	}
	return { present: true, value }
}

/** Writes or removes the change on its parent; `false` when the parent cannot hold that key. */
function assign(container: unknown, last: Seg, change: Change): boolean {
	if ("remove" in change) {
		if (!isObj(container) || typeof last !== "string") return false
		Reflect.deleteProperty(container, last)
		return true
	}
	if (Array.isArray(container) && typeof last === "number") {
		container[last] = change.set
		return true
	}
	if (isObj(container) && typeof last === "string") {
		setOwn(container, last, change.set)
		return true
	}
	return false
}

function setNode(root: unknown, segs: readonly Seg[], change: Change): unknown | undefined {
	if (segs.length === 0) return "remove" in change ? undefined : change.set
	const container = locate(root, segs.slice(0, -1))?.value
	const last = segs[segs.length - 1]
	if (last === undefined || !isContainer(container) || !assign(container, last, change)) {
		return undefined
	}
	return root
}

/** One mutation: 1 operator (60%), 2 (25%) or 3 to 4 (15%), each on a random site it applies to. */
function pickCount(rng: Rng): number {
	const roll = rng.next()
	if (roll < 0.6) return 1
	return roll < 0.85 ? 2 : 3 + rng.int(2)
}

type Step = { readonly root: unknown; readonly label: string }

/** One random operator on one site. A mutant takes at most one `deep-nest`: stacked nests overflow the stack. */
function randomStep(
	root: unknown,
	sites: readonly Site[],
	rng: Rng,
	nested: boolean,
): Step | undefined {
	for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
		const site = rng.pick(sites)
		const node = locate(root, site.segs)
		if (node === undefined) continue
		const weights = weightsFor(site, node.value, node.present).filter(
			([name]) => !nested || name !== "deep-nest",
		)
		if (weights.length === 0) continue
		const name = rng.weighted(weights)
		const change = opNamed(name)({
			value: node.value,
			rng,
			encoding: site.encoding,
			json: site.mode === "json",
		})
		const next = change === undefined ? undefined : setNode(root, site.segs, change)
		if (next !== undefined) return { root: next, label: `${name}@${pathOf(site.segs) || "$"}` }
	}
	return undefined
}

/** A mutant of an input: a deep copy with one to four operators applied, and the labels of those applied. */
export function mutate(input: unknown, sites: readonly Site[], rng: Rng): Mutant {
	let root = structuredClone(input)
	const ops: string[] = []
	const count = pickCount(rng)
	let nested = false
	for (let k = 0; k < count; k++) {
		const step = randomStep(root, sites, rng, nested)
		if (step === undefined) continue
		root = step.root
		ops.push(step.label)
		nested = nested || step.label.startsWith("deep-nest@")
	}
	return { input: root, ops }
}
