import { isObj } from "./ops-types"
import type { Site } from "./site-types"

export type Weighted = readonly [string, number]

const TEXT_W: Weighted[] = [
	["nfd", 2],
	["combining", 1],
	["surrogate", 2],
	["empty", 1],
	["grow", 1],
	["replace", 2],
	["zero-width", 1],
]
const BYTE_W: Weighted[] = [
	["flip-bit", 4],
	["set-byte", 2],
	["insert-byte", 2],
	["delete-byte", 2],
	["truncate", 2],
	["extend", 1],
	["resize", 1],
	["zero-fill", 1],
]
const INT_W: Weighted[] = [
	["int-boundary", 4],
	["int-nudge", 2],
]
const ARRAY_W: Weighted[] = [
	["arr-dup", 1],
	["arr-remove", 1],
	["arr-swap", 1],
	["arr-grow", 0.5],
]
const OBJECT_W: Weighted[] = [
	["obj-reorder", 2],
	["obj-delete", 2],
	["obj-add", 1],
	["obj-duplicate", 2],
	["obj-swap", 1],
]
const SHAPE_W: Weighted[] = [
	["retype", 2],
	["deep-nest", 1],
]

function stringWeights(site: Site): Weighted[] {
	if (site.encoding === undefined) return TEXT_W
	const sealed: Weighted[] = site.kind?.sealed === true ? [["suite-byte", 2]] : []
	const textLevel: Weighted[] =
		site.mode !== "json"
			? []
			: [
					["text-invalid", 1],
					["text-drop", 1],
					...(site.encoding === "hex" ? [["text-upper", 1] as Weighted] : []),
				]
	return [...BYTE_W, ...sealed, ...textLevel]
}

function leafWeights(site: Site, value: unknown): Weighted[] {
	const out: Weighted[] = []
	if (typeof value === "string" && site.kind?.base !== "cause") out.push(...stringWeights(site))
	else if (typeof value === "number") out.push(...INT_W)
	else if (typeof value === "boolean") out.push(["bool-negate", 1])
	if (site.kind?.base === "cause") {
		out.push(["cause-restore", 2])
		if (site.mode === "json") out.push(["cause-remove", 1])
	}
	return out
}

function shapeWeights(site: Site, value: unknown): Weighted[] {
	if (Array.isArray(value)) return site.mode === "json" || site.structural ? ARRAY_W : []
	if (isObj(value)) {
		if (site.mode !== "json") return []
		return site.ordered ? OBJECT_W.filter(([name]) => name !== "obj-reorder") : OBJECT_W
	}
	return leafWeights(site, value)
}

/** The operators that apply to a site as it is now, each with its weight. Empty when none does. */
export function weightsFor(site: Site, value: unknown, present: boolean): Weighted[] {
	if (!present) return site.absent && site.kind?.base === "cause" ? [["add-u32", 2]] : []
	const retype = site.retype ? SHAPE_W : []
	return [...shapeWeights(site, value), ...retype]
}
