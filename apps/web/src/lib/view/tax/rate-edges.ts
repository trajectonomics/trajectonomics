/** One taxable-income label on the rate chart's x axis, placed at its percent of the plot. */
export interface RateEdge {
	readonly key: string
	readonly amount: string
	readonly x: number
	readonly align: "start" | "middle" | "end"
	readonly marker: boolean
}

function alignOf(x: number): "start" | "middle" | "end" {
	if (x < 6) return "start"
	return x > 94 ? "end" : "middle"
}

/**
 * The income labels that fit: the marker is always kept, and a bracket edge stays only when it is at least
 * `gap` percent from every label already kept. Candidates are read right to left, so the nearest to the
 * marker has first claim on the space. Only percentages are compared; no money is read or added.
 */
export function pickEdges(
	edges: readonly { key: string; amount: string; x: number }[],
	marker: { amount: string; x: number } | null,
	gap = 12,
): RateEdge[] {
	const kept: RateEdge[] =
		marker === null
			? []
			: [
					{
						key: "marker",
						amount: marker.amount,
						x: marker.x,
						align: alignOf(marker.x),
						marker: true,
					},
				]
	for (const edge of [...edges].sort((a, b) => b.x - a.x)) {
		if (kept.every((one) => Math.abs(one.x - edge.x) >= gap)) {
			kept.push({ ...edge, align: alignOf(edge.x), marker: false })
		}
	}
	return kept.sort((a, b) => a.x - b.x)
}
