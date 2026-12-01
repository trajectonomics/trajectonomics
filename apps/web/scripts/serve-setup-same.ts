// The value comparisons serve-setup-resume.ts makes between what a save wrote and what a re-read states.

/** A household without the `lifeEnds` a read states and a write does not store, so a write's own answer compares. */
export function withoutEnds(household: unknown): unknown {
	if (typeof household !== "object" || household === null) return household
	const { lifeEnds: _lifeEnds, ...rest } = household as Record<string, unknown>
	return rest
}

/** Whether two JSON values are equal by value, whatever their key order. */
export function sameJson(left: unknown, right: unknown): boolean {
	if (left === right) return true
	if (typeof left !== "object" || typeof right !== "object" || left === null || right === null)
		return false
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((item, index) => sameJson(item, right[index]))
		)
	const one = left as Record<string, unknown>
	const two = right as Record<string, unknown>
	const keys = Object.keys(one)
	return (
		keys.length === Object.keys(two).length &&
		keys.every((key) => Object.hasOwn(two, key) && sameJson(one[key], two[key]))
	)
}
