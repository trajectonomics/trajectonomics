import { isObj } from "./ops-types"
import { childPath, matchesAny, normalize, pathOf, type Seg, topOf } from "./paths"
import { causeKeys, siteOf } from "./site-build"
import type { Mode, Site } from "./site-types"
import type { Spec } from "./spec"

export function modeOf(norm: string, spec: Spec): Mode {
	if (matchesAny(norm, spec.json)) return "json"
	return spec.params?.includes(topOf(norm)) === true ? "param" : "none"
}

type Ctx = { readonly spec: Spec; readonly causes: ReadonlyMap<string, readonly string[]> }

/** Every node a mutant may touch, in input order: containers, arrays, leaves and absent cause keys. */
export function sitesOf(input: unknown, spec: Spec): Site[] {
	const out: Site[] = []
	visit(input, [], { spec, causes: causeKeys(spec) }, out)
	return out
}

/** A node in its spec: its mode, whether its array is structural, and whether its own value may be retyped. */
type At = {
	readonly mode: Mode
	readonly structural: boolean
	readonly retype: boolean
	readonly ordered: boolean
	readonly norm: string
}

function atOf(norm: string, spec: Spec): At {
	const mode = modeOf(norm, spec)
	const structural = spec.structural?.includes(norm) === true
	const isRoot = spec.json?.includes(norm) === true
	const retype = mode === "json" && (!isRoot || spec.retype?.includes(norm) === true)
	const ordered = matchesAny(norm, spec.ordered)
	return { mode, structural, retype, ordered, norm }
}

function visit(value: unknown, segs: readonly Seg[], ctx: Ctx, out: Site[]): void {
	const norm = normalize(pathOf(segs))
	if (matchesAny(norm, ctx.spec.trusted)) return
	const at = atOf(norm, ctx.spec)
	if (Array.isArray(value)) {
		visitArray(value, segs, at, ctx, out)
	} else if (isObj(value)) {
		visitObject(value, segs, at, ctx, out)
	} else if (at.mode !== "none") {
		const token = Object.hasOwn(ctx.spec.leaves, norm) ? ctx.spec.leaves[norm] : undefined
		out.push(siteOf(segs, { mode: at.mode, token, retype: at.retype }))
	}
}

function visitArray(value: unknown[], segs: readonly Seg[], at: At, ctx: Ctx, out: Site[]): void {
	if (at.mode === "json" || at.structural) {
		out.push(siteOf(segs, { mode: at.mode, structural: at.structural, retype: at.retype }))
	}
	for (const [index, item] of value.entries()) visit(item, [...segs, index], ctx, out)
}

function visitObject(
	value: Record<string, unknown>,
	segs: readonly Seg[],
	at: At,
	ctx: Ctx,
	out: Site[],
): void {
	if (at.mode === "json") {
		out.push(siteOf(segs, { mode: at.mode, retype: at.retype, ordered: at.ordered }))
	}
	for (const key of ctx.causes.get(at.norm) ?? []) {
		if (at.mode !== "none" && !Object.hasOwn(value, key)) {
			const token = ctx.spec.leaves[childPath(at.norm, key)]
			out.push(siteOf([...segs, key], { mode: at.mode, token, absent: true }))
		}
	}
	for (const key of Object.keys(value)) visit(value[key], [...segs, key], ctx, out)
}
