import { canon } from "./canon"
import { isObj } from "./ops-types"
import { normalize, pathOf, type Seg } from "./paths"
import type { Spec } from "./spec"

/** A path where the mutant differs from the original: its values before and after (`undefined` when absent). */
export type Changed = { readonly norm: string; readonly before: unknown; readonly after: unknown }

/** The paths where two inputs differ. Objects compare by key, arrays by index or, when unordered, as multisets. */
export function changedPaths(before: unknown, after: unknown, spec: Spec): Changed[] {
	const out: Changed[] = []
	diff(before, after, [], new Set(spec.unordered ?? []), out)
	return out
}

type Path = readonly Seg[]

function push(out: Changed[], segs: Path, before: unknown, after: unknown, suffix = ""): void {
	out.push({ norm: `${normalize(pathOf(segs))}${suffix}`, before, after })
}

function diff(a: unknown, b: unknown, segs: Path, unordered: Set<string>, out: Changed[]): void {
	if (Object.is(a, b)) return
	if (Array.isArray(a) && Array.isArray(b)) {
		diffArray(a, b, segs, unordered, out)
	} else if (isObj(a) && isObj(b)) {
		diffObject(a, b, segs, unordered, out)
	} else {
		push(out, segs, a, b)
	}
}

function diffArray(
	a: unknown[],
	b: unknown[],
	segs: Path,
	unordered: Set<string>,
	out: Changed[],
): void {
	if (unordered.has(normalize(pathOf(segs)))) {
		if (multisetOf(a) !== multisetOf(b)) push(out, segs, a, b, "[*]")
		return
	}
	const length = Math.max(a.length, b.length)
	for (let index = 0; index < length; index++) {
		const child = [...segs, index]
		if (index >= a.length || index >= b.length) push(out, child, a[index], b[index])
		else diff(a[index], b[index], child, unordered, out)
	}
}

function diffObject(
	a: Record<string, unknown>,
	b: Record<string, unknown>,
	segs: Path,
	unordered: Set<string>,
	out: Changed[],
): void {
	for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
		const child = [...segs, key]
		if (Object.hasOwn(a, key) && Object.hasOwn(b, key)) {
			diff(a[key], b[key], child, unordered, out)
		} else {
			push(out, child, own(a, key), own(b, key))
		}
	}
}

const own = (object: Record<string, unknown>, key: string): unknown =>
	Object.hasOwn(object, key) ? object[key] : undefined

function multisetOf(items: readonly unknown[]): string {
	return items.map(canon).sort().join("\n")
}
