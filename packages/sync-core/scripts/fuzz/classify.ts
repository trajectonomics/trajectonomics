import { decodesTo } from "./codec"
import type { Changed } from "./diff"
import { matchesAny } from "./paths"
import { parseKind, type Spec } from "./spec"

export type Verdict = "equivalent" | "fixed" | "bound" | "free" | "other"

/** A fixed-length byte leaf that no longer decodes to its length. */
function breaksFixedLength(change: Changed, spec: Spec): boolean {
	const token = Object.hasOwn(spec.leaves, change.norm) ? spec.leaves[change.norm] : undefined
	if (token === undefined) return false
	const kind = parseKind(token)
	if (kind.fixed === undefined || (kind.base !== "hex" && kind.base !== "b64u")) return false
	return !decodesTo(change.after, kind.base, kind.fixed)
}

/** A hex leaf whose only change is the case of its digits: the same bytes, spelled another way. */
function spellingOnly(change: Changed, spec: Spec): boolean {
	const token = Object.hasOwn(spec.leaves, change.norm) ? spec.leaves[change.norm] : undefined
	if (token === undefined || parseKind(token).base !== "hex") return false
	const { before, after } = change
	return (
		typeof before === "string" &&
		typeof after === "string" &&
		before !== after &&
		before.toLowerCase() === after.toLowerCase()
	)
}

/**
 * The first rule that fits, in order: no change, a broken fixed length, bound, free, else other. A
 * spelling-only change is not a new value, so it is other: its answer must match or be refused.
 */
export function classify(changes: readonly Changed[], spec: Spec): Verdict {
	if (changes.length === 0) return "equivalent"
	const effective = changes.filter((change) => !spellingOnly(change, spec))
	if (effective.length === 0) return "other"
	return classifyValues(effective, spec)
}

function classifyValues(changes: readonly Changed[], spec: Spec): Verdict {
	if (changes.some((change) => breaksFixedLength(change, spec))) return "fixed"
	if (changes.some((change) => matchesAny(change.norm, spec.bound))) return "bound"
	if (changes.every((change) => matchesAny(change.norm, spec.free))) return "free"
	return "other"
}
