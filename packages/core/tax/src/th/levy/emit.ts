import { resolveThFilingStatus } from "../validate"
import { addAllowanceMeasures } from "./allowances"
import { addAssessableMeasures } from "./assessable"
import { addMinimumGrossTax, addProgressiveTax, addRegularTax } from "./brackets"
import { addClaimMeasures } from "./claims"
import { addExpenseMeasures } from "./expenses"
import { addFilerReads } from "./filer-reads"
import { addThLevyScope } from "./filer-tallies"
import { validateThFilers } from "./filers"
import { ThLevyGraph } from "./graph"
import type { ThLevy, ThLevyMonthDay } from "./graph-types"
import { ThLevyMeasureId } from "./measure-ids"
import type { ThLevyProfile } from "./profile-types"
import { addSection40_4 } from "./regimes"
import { validateSharedMortgage } from "./shared-mortgage-check"

/** Default Levy id: Thailand Personal Income Tax for the 2026 tax year. */
const DEFAULT_ID = "th-2026-pit"

/** Default period start: the calendar tax year. */
const DEFAULT_PERIOD: ThLevyMonthDay = { month: 1, day: 1 }

/** Default Settlement: the annual return date following the tax year (Revenue Code Section 56). */
const DEFAULT_SETTLEMENT: ThLevyMonthDay = { month: 3, day: 31 }

/**
 * Emits a Thailand 2026 Personal Income Tax rule set as sim-core Levy data.
 *
 * Purpose: Lets sim-core charge the annual PIT assessment from Flow tallies without importing
 * this package. The profile, elections, and 2026 statutory parameters are frozen at emit time;
 * income and contribution amounts arrive as Flow tallies under the exported labels.
 * Math: `due = max(progressive, minimum gross tax) + final withholding tax
 * - final withholding tax - Section 47 bis credit`, which is the calculator's `netTaxPayable`
 * when no separate sheet, real estate, or other withholding is supplied.
 * Units: Every monetary Measure is integer satang.
 * There is no `taxYear` on the profile: the emitted Levy always carries the
 * latest sourced year's parameters (2026, `TH_2026_PARAMETERS.taxYear`), so a
 * caller planning for a later year compares it against `th.taxYear` itself.
 * With `profile.filers`, each Filer's income is tallied under its Filer labels, and a joint Return
 * of two Filers is one bracket walk over the sum, with each Filer's own Section 42 bis ceiling.
 * Throws: TaxValidationError for an unknown `filingStatus`, an invalid profile allowance,
 * donation, actual expense, rate, shared loan, or a `filers` list the filing status does
 * not allow.
 *
 * @param profile Taxpayer profile and elections fixed at emit time.
 * @statute Thailand Revenue Code Sections 40, 42 bis, 47, 47 bis, 48(1)–(2), 50(2)(g), 56.
 */
export function emitThLevy(profile: ThLevyProfile = {}): ThLevy {
	const graph = new ThLevyGraph()
	const status = resolveThFilingStatus(profile.filingStatus)
	if (profile.sharedMortgage !== undefined) {
		validateSharedMortgage(profile, profile.sharedMortgage)
	}
	const filers = profile.filers && validateThFilers(profile.filers, status)
	const scope = addThLevyScope(graph, filers, status)
	const tallies = scope.total
	const section40_4 = addSection40_4(graph, tallies, profile.section40_4)
	const assessable = addAssessableMeasures(graph, tallies, section40_4)
	const reads = addFilerReads(graph, scope, profile, assessable.total)
	const expenses = addExpenseMeasures(graph, tallies, profile.expenses, scope.views)
	const allowances = addAllowanceMeasures(
		graph,
		tallies,
		profile,
		assessable.total,
		expenses,
		reads,
	)
	const progressive = addProgressiveTax(graph, allowances.netTaxable)
	const minimum = addMinimumGrossTax(graph, assessable.grossNonEmployment)
	const regular = addRegularTax(graph, progressive, minimum.applicable)
	const total = graph.add(regular, section40_4.finalWithholdingTax, ThLevyMeasureId.TotalTax)
	const credits = graph.add(section40_4.finalWithholdingTax, section40_4.dividendCredit)
	const netPayable = graph.sub(total, credits, ThLevyMeasureId.NetTaxPayable)
	addClaimMeasures(graph, profile.allowances)
	return graph.build(
		profile.levy?.id ?? DEFAULT_ID,
		profile.levy?.period ?? DEFAULT_PERIOD,
		profile.levy?.settlement ?? DEFAULT_SETTLEMENT,
		netPayable,
	)
}
