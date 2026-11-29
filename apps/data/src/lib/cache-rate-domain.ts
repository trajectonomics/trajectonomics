/** The x-axis bounds for the cache-rate chart: 100 at the top, and a floor just under the plans. */
export function cacheRateDomain(rates: readonly number[]): readonly [number, number] {
	if (rates.length === 0) return [0, 100]
	const lowest = Math.min(...rates)
	if (!Number.isFinite(lowest)) return [0, 100]
	return [Math.max(0, Math.min(90, Math.floor(lowest) - 3)), 100]
}
