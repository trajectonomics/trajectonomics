import type { Encoding } from "./codec"
import type { Seg } from "./paths"
import type { Mode, Site } from "./site-types"
import { type Kind, parseKind, type Spec } from "./spec"

/** Each optional cause leaf, keyed by the normalised path of the object that would hold it. */
export function causeKeys(spec: Spec): Map<string, string[]> {
	const out = new Map<string, string[]>()
	for (const [pattern, token] of Object.entries(spec.leaves)) {
		if (parseKind(token).base !== "cause") continue
		const dot = pattern.lastIndexOf(".")
		const parent = dot < 0 ? "" : pattern.slice(0, dot)
		out.set(parent, [...(out.get(parent) ?? []), pattern.slice(dot + 1)])
	}
	return out
}

function encodingOf(kind: Kind | undefined): Encoding | undefined {
	if (kind?.base === "hex" || kind?.base === "b64u") return kind.base === "hex" ? "hex" : "b64u"
	return undefined
}

export function siteOf(
	segs: readonly Seg[],
	fields: {
		mode: Mode
		token?: string | undefined
		structural?: boolean
		retype?: boolean
		absent?: boolean
		ordered?: boolean
	},
): Site {
	const kind = fields.token === undefined ? undefined : parseKind(fields.token)
	return {
		segs,
		mode: fields.mode,
		kind,
		encoding: encodingOf(kind),
		structural: fields.structural ?? false,
		retype: fields.retype ?? false,
		absent: fields.absent ?? false,
		ordered: fields.ordered ?? false,
	}
}
