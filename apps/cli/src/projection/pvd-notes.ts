import type { Scenario } from "@trajectonomics/core/sim"
import { ThLevyContributionLabel } from "@trajectonomics/core/tax/th"
import { PROGRAM_NAME } from "../program-name"
import { withdrawAccount } from "./withdraw-account"

export const PVD_CASH_OUT_NOTE: string = `${PROGRAM_NAME} does not compute tax on a provident fund cash-out; the tax shown leaves it out.`

/** A Tally label without its Filer suffix. */
function bare(label: string): string {
	const at = label.indexOf("@")
	return at < 0 ? label : label.slice(0, at)
}

/**
 * The Accounts the plan's own PVD contributions pay into. A withdrawal from one of them is a
 * cash-out: the engine refuses a Tally label on a withdrawal (`FIELD_NOT_ALLOWED`), so no Levy
 * tallies the money leaving the fund and the tax on leaving it early is left out of every figure.
 */
export function pvdAccounts(document: Scenario): ReadonlySet<string> {
	const accounts = new Set<string>()
	for (const flow of document.flows ?? []) {
		if (
			flow.kind === "contribution" &&
			typeof flow.label === "string" &&
			bare(flow.label) === ThLevyContributionLabel.Pvd
		) {
			accounts.add(flow.target)
		}
	}
	return accounts
}

/**
 * The sentence a taxed computation adds when the plan draws on a PVD Account, whether by a
 * withdrawal Flow or a `cashflow.withdraw` entry. Without a Levy there is no tax figure that could
 * mislead, so the sentence is left out.
 */
export function pvdCashOutNotes(document: Scenario, taxApplied: boolean): string[] {
	if (!taxApplied) return []
	const accounts = pvdAccounts(document)
	if (accounts.size === 0) return []
	const flowed = (document.flows ?? []).some(
		(flow) => flow.kind === "withdrawal" && accounts.has(flow.source),
	)
	const routed = (document.cashflow?.withdraw ?? []).some((entry) =>
		accounts.has(withdrawAccount(entry)),
	)
	return flowed || routed ? [PVD_CASH_OUT_NOTE] : []
}
