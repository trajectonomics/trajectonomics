/**
 * Where step Work shows a refusal (web ADR 0053): on the income or pot row it names when the page draws that row,
 * and above Next otherwise, so a refusal of a cost, a person, the stop age or a tax flag is never left unshown. Pure.
 */
import type { SetupRefusal } from "../../edit/setup-refusal"
import type { IncomeDraft, PotDraft } from "./work"

/** The rows step Work draws a refusal on: every income row, and each pot row while the pot is asked. */
export function drawnRows(
	incomes: readonly IncomeDraft[],
	pot: readonly PotDraft[] | null,
): ReadonlySet<string> {
	return new Set([
		...incomes.map((row) => row.id),
		...(pot ?? []).map((row) => `pot-${row.person}`),
	])
}

/** Whether the refusal goes above Next: it names no row, or a row this page does not draw. */
export function refusalOnForm(refusal: SetupRefusal | null, drawn: ReadonlySet<string>): boolean {
	return refusal !== null && (refusal.row === null || !drawn.has(refusal.row))
}
