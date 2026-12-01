/**
 * Step Work's and Spending's flow ids: the next is `in-N` or `out-N`, where N is the highest over every stored and
 * current `in-N` and `out-N` id plus one. One counter for both kinds, so an income never reuses a cost's number, as
 * `nextDependentId` never reuses a person's. Pure: the ids in, the next id out.
 */
function highestOf(ids: readonly string[]): number {
	let highest = 0
	for (const id of ids) {
		const found = /^(?:in|out)-(\d+)$/.exec(id)
		if (found !== null) highest = Math.max(highest, Number(found[1]))
	}
	return highest
}

/** The next income id, `in-N`. */
export function nextIncomeId(ids: readonly string[]): `in-${number}` {
	return `in-${highestOf(ids) + 1}`
}

/** The next cost id, `out-N`, from the same counter. */
export function nextCostId(ids: readonly string[]): `out-${number}` {
	return `out-${highestOf(ids) + 1}`
}
