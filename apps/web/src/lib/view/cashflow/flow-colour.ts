/**
 * The colour of each use of a span's money, shared by the Cash flow waterfall and the flow diagram (owner,
 * 2026-11-29: "each category has its own colour"). Tax, saving and money left over keep one colour each; the
 * spending categories take blue then violet in the CLI's order, then the same two at lower strengths.
 */
import type { FlowKind } from "../../chart/flow-types"

// Orange stays out (brand ADR 0006: orange means "free to stop"), and the accent is left over's own colour.
const SPENDING = ["fill-chart-1", "fill-chart-3"] as const
// Each hue's lower strengths, full first: the lowest step of each still clears 3:1 on cream (#faf7f0) —
// blue from /75, violet from /70 — so every diluted category keeps a boundary.
const STRENGTHS = [
	["", "/85", "/75"],
	["", "/80", "/70"],
] as const

/** The fill of the spending category at this place among the span's spending categories. */
export function spendingFill(index: number): string {
	const at = Math.max(0, Math.floor(index))
	const hueAt = at % SPENDING.length
	const hue = SPENDING[hueAt] ?? SPENDING[0]
	const strengths = STRENGTHS[hueAt] ?? STRENGTHS[0]
	const strength = strengths[Math.floor(at / SPENDING.length) % strengths.length] ?? ""
	return `${hue}${strength}`
}

/** The fill of one use, or null for a kind that is not a use (the sources keep their own fill). */
export function useFill(kind: FlowKind, spendingIndex = 0): string | null {
	if (kind === "tax") return "fill-chart-4"
	if (kind === "saving") return "fill-chart-2"
	if (kind === "left-over") return "fill-accent"
	if (kind === "spending") return spendingFill(spendingIndex)
	return null
}

/** Each use's fill by its key, counting the spending categories in the order given (the CLI's). */
export function useFills(
	uses: readonly { readonly key: string; readonly kind: FlowKind }[],
): ReadonlyMap<string, string> {
	const fills = new Map<string, string>()
	let spending = 0
	for (const use of uses) {
		const fill = useFill(use.kind, spending)
		if (use.kind === "spending") spending += 1
		if (fill !== null && !fills.has(use.key)) fills.set(use.key, fill)
	}
	return fills
}
