/**
 * The one-plan MVP (owner, 2026-11-30; web ADR 0049). While this is true the Dashboard offers one plan,
 * a short navigation, and no way into the features below. Set it to false to bring every feature back:
 * each place it hides is marked with a comment that names ONE_PLAN_MVP.
 */
export const ONE_PLAN_MVP = true

/** The pages the MVP hides: no navigation entry and no link from a visible page. Their routes still answer. */
export const MVP_HIDDEN_PATHS: readonly string[] = [
	"/compare/",
	"/reports/",
	"/chance/",
	"/chance/path/",
	"/optimize/withdrawals/",
	"/estate/",
	"/optimize/allowances/",
	"/ledger/",
	"/health/",
	"/plans/",
]

/** Whether the MVP hides the page at a path (a path with its trailing slash, as the routes use). */
export function hiddenByMvp(path: string): boolean {
	return MVP_HIDDEN_PATHS.includes(path)
}
