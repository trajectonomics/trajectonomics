import { rankBy } from "./rank"
import type { PlottedDot } from "./scatter"

/**
 * One plan's dots, joined in price order: its most expensive tier first, down to its cheapest.
 * A dot without a plan is a group of its own, named by its key.
 */
export type ScatterLadder = {
	/** The plan whose colour the line and dots draw, or the key of a dot with no plan. */
	plan: string
	/** The key of the dot at the top of the ladder: the most expensive tier. */
	head: string
	/** Each dot's position, most expensive first; empty for a group of one. */
	path: { cx: number; cy: number }[]
	/** Every dot's key, in path order. */
	members: string[]
}

/**
 * Groups the dots by plan, each group's members ordered from its most expensive tier to its
 * cheapest. A null price sorts last. A group of one has an empty path because it joins nothing.
 */
export function ladders(dots: readonly PlottedDot[]): ScatterLadder[] {
	const groups = new Map<string, PlottedDot[]>()
	for (const dot of dots) {
		const plan = dot.plan ?? dot.key
		const group = groups.get(plan) ?? []
		group.push(dot)
		groups.set(plan, group)
	}
	const result: ScatterLadder[] = []
	for (const [plan, group] of groups) {
		const ordered = rankBy(group, (dot) => dot.price ?? null)
		const head = ordered[0]
		if (head === undefined) continue
		result.push({
			plan,
			head: head.key,
			path: ordered.length > 1 ? ordered.map((dot) => ({ cx: dot.cx, cy: dot.cy })) : [],
			members: ordered.map((dot) => dot.key),
		})
	}
	return result
}

/**
 * "hover" when any two dots of the group sit within `minGapPx` of each other, so their names
 * would collide; otherwise "names", and every member can carry its own label.
 */
export function labelMode(group: Pick<ScatterLadder, "path">, minGapPx = 28): "names" | "hover" {
	for (let first = 0; first < group.path.length; first += 1) {
		for (let second = first + 1; second < group.path.length; second += 1) {
			const a = group.path[first]
			const b = group.path[second]
			if (a === undefined || b === undefined) continue
			if (Math.hypot(a.cx - b.cx, a.cy - b.cy) < minGapPx) return "hover"
		}
	}
	return "names"
}
