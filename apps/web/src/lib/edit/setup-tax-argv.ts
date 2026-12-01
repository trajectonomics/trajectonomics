/**
 * The `scenario tax` write a `save-setup` runs after its household (design H §4): the Levy for the status the answers
 * derive, one label per income Flow, and every Return's claims. A value is `person=value` only for a separate filing,
 * which is a pair of Returns; otherwise it is bare, and a zero or an empty field is left out. A one-return filing takes
 * the Return of its claimant by person: the sole earner, or `me` for a joint filing. A plan with no income writes no
 * Levy, because the CLI's own dry run cannot catch it. Pure.
 */
import type { WriteCommand } from "./command"
import type { SetupEdit, SetupTax } from "./setup-edit"
import { claimantOf, filingStatus, type SetupFilingStatus } from "./setup-tax"
import { TAX_JURISDICTION } from "./tax-command"
import { AMOUNT_KEYS, COUNT_KEYS, earlierIncomeTokens, flagOf } from "./tax-flags"
import { labelTokens } from "./tax-labels"

/** The claim flags in the order they are written: the counts, then the amounts. */
const CLAIM_KEYS = [...COUNT_KEYS, ...AMOUNT_KEYS] as const

/** Whether a stated value is nothing, so its flag is left out. */
function nothing(value: string): boolean {
	return Number(value) === 0
}

/** One claim's flags: each Return's stated value under its flag, qualified by person only for a separate filing. */
function claimTokens(
	returns: SetupTax["returns"],
	qualified: boolean,
	key: (typeof CLAIM_KEYS)[number],
): string[] {
	return returns.flatMap(({ person, claims }) => {
		const value = claims[key]
		if (value === undefined || nothing(value)) return []
		if (key === "sharedMortgageInterest") return ["--mortgage-interest", `shared=${value}`]
		return [flagOf(key), qualified ? `${person}=${value}` : value]
	})
}

/**
 * The argv of one tax write, dry or real. The claims come in one fixed order, each flag for every Return of it, and
 * a one-return filing states only its claimant's Return, chosen by person and never by position.
 */
function taxArgv(
	tax: SetupTax,
	status: SetupFilingStatus,
	claimant: string | null,
	plan: string,
	dryRun: boolean,
): string[] {
	const qualified = status === "married_separate"
	const returns = qualified ? tax.returns : tax.returns.filter((entry) => entry.person === claimant)
	const values = CLAIM_KEYS.flatMap((key) => claimTokens(returns, qualified, key))
	return [
		"scenario",
		"tax",
		plan,
		"--tax",
		TAX_JURISDICTION,
		"--filing-status",
		status,
		...earlierIncomeTokens(),
		...labelTokens(tax.labels),
		...values,
		...(dryRun ? ["--dry-run"] : []),
		"--json",
	]
}

/** The tax write's dry run and real run, or none when the answers state no tax or no income Flow to tax. */
export function setupTaxCommands(body: SetupEdit): WriteCommand[] {
	const tax = body.tax
	const status = filingStatus(body)
	if (tax === null || status === null) return []
	const claimant = claimantOf(body, status)
	return [
		{ argv: taxArgv(tax, status, claimant, body.plan, true) },
		{ argv: taxArgv(tax, status, claimant, body.plan, false) },
	]
}
