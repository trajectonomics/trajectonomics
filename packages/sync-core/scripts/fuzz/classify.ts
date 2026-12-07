import { decodesTo } from "./codec"
import type { Changed } from "./diff"
import { matchesAny } from "./paths"
import { parseKind, type Spec } from "./spec"

export type Verdict = "equivalent" | "fixed" | "bound" | "free" | "other"

const tokenOf = (change: Changed, spec: Spec): string | undefined =>
	Object.hasOwn(spec.leaves, change.norm) ? spec.leaves[change.norm] : undefined

/**
 * A fixed-length byte leaf that no longer decodes to its length. A leaf the spec calls optional and
 * that is now absent has no length to break.
 */
function breaksFixedLength(change: Changed, spec: Spec): boolean {
	const token = tokenOf(change, spec)
	if (token === undefined) return false
	const kind = parseKind(token)
	if (kind.fixed === undefined || (kind.base !== "hex" && kind.base !== "b64u")) return false
	if (change.after === undefined && matchesAny(change.norm, spec.optional)) return false
	return !decodesTo(change.after, kind.base, kind.fixed)
}

/** A hex leaf whose only change is the case of its digits: the same bytes, spelled another way. */
function spellingOnly(change: Changed, spec: Spec): boolean {
	const token = tokenOf(change, spec)
	if (token === undefined || parseKind(token).base !== "hex") return false
	const { before, after } = change
	return (
		typeof before === "string" &&
		typeof after === "string" &&
		before !== after &&
		before.toLowerCase() === after.toLowerCase()
	)
}

/** A number whose only change is `0` to `-0` or back: the same JSON and the same bytes. */
function signOfZeroOnly(change: Changed): boolean {
	return (
		typeof change.before === "number" &&
		typeof change.after === "number" &&
		change.before === change.after
	)
}

/** An element of a listed array that was removed: a truncation of its end, which a signed log allows. */
function truncation(change: Changed, spec: Spec): boolean {
	if (change.before === undefined || change.after !== undefined) return false
	return (spec.truncatable ?? []).some((list) => change.norm === `${list}[*]`)
}

function classifyValues(changes: readonly Changed[], spec: Spec): Verdict {
	if (changes.some((change) => breaksFixedLength(change, spec))) return "fixed"
	if (changes.some((change) => matchesAny(change.norm, spec.bound))) return "bound"
	if (changes.every((change) => matchesAny(change.norm, spec.free))) return "free"
	return "other"
}

/**
 * The first rule that fits, in order: no change, a broken fixed length, bound, free, else other. A
 * spelling-only or sign-of-zero change is not a new value, so it is other: its answer must match or
 * be refused. Dropping a truncation leaves the rest to classify; a truncation alone is free.
 */
export function classify(changes: readonly Changed[], spec: Spec): Verdict {
	if (changes.length === 0) return "equivalent"
	const effective = changes.filter(
		(change) => !spellingOnly(change, spec) && !signOfZeroOnly(change),
	)
	if (effective.length === 0) return "other"
	const kept = effective.filter((change) => !truncation(change, spec))
	if (kept.length === 0) return "free"
	return classifyValues(kept, spec)
}
