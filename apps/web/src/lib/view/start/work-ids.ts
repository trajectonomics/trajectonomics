/**
 * Step Work's income ids: the next is `in-N`, where N is the highest over every stored and current `in-N` and
 * `out-N` id plus one. One counter for both kinds, so an income never reuses a cost's number, as `nextDependentId`
 * never reuses a person's. Pure: the ids in, the next id out.
 */
export function nextIncomeId(ids: readonly string[]): `in-${number}` {
	let highest = 0
	for (const id of ids) {
		const found = /^(?:in|out)-(\d+)$/.exec(id)
		if (found !== null) highest = Math.max(highest, Number(found[1]))
	}
	return `in-${highest + 1}`
}
