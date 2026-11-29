const INCOME = new Set(["income", "payout", "employer", "withdrawal", "drawn", "refund"])

const CATEGORY_FILLS = [
	"fill-chart-5",
	"fill-chart-1",
	"fill-chart-3",
	"fill-chart-2",
	"fill-chart-4",
] as const

export function flowColour(key: string, index: number): string {
	if (INCOME.has(key)) return "fill-success/70"
	if (key === "left over" || key === "left-over") return "fill-accent"
	const at = ((index % CATEGORY_FILLS.length) + CATEGORY_FILLS.length) % CATEGORY_FILLS.length
	return CATEGORY_FILLS[at] ?? "fill-chart-1"
}
