/** Step Tax's fixtures: a Snapshot whose plan states a setup body's household and Flows, and the tax years its
 * projection reports after a save. */
import type { ScenarioDocument, Snapshot, TaxProfile, TaxYear } from "../../contract"
import type { SetupEdit } from "../../edit/setup-edit"
import { setupHousehold } from "../../edit/setup-household"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import { type LedgerAccount, planLedger } from "./route-fixtures.test-support"
import { SETUP_PLAN_NAME } from "./setup"

/** A separate-filing couple's stored profile: one child and the social security ceiling claimed by each. */
export const COUPLE_TAX_PROFILE: TaxProfile = {
	tax: "th-2026",
	filingStatus: "married_separate",
	children: 1,
	childrenAtHigherRate: 1,
	claimsHolder: "me",
	socialSecurity: 10500,
	returns: {
		me: { children: 1, childrenAtHigherRate: 1, socialSecurity: 10500 },
		partner: { children: 1, childrenAtHigherRate: 1, socialSecurity: 10500 },
	},
}

/** One tax year's row, with the CLI's fields a test leaves out filled from a 2027 separate Return of 475.00. */
export function taxYear(overrides: Partial<TaxYear> = {}): TaxYear {
	return {
		levy: "th-2026",
		from: "2027-01-01",
		to: "2027-12-31",
		settlementDate: "2028-03-31",
		due: "475.00",
		prepaid: "0.00",
		owed: "475.00",
		settled: false,
		partial: false,
		assumptions: [],
		...overrides,
	}
}

/** The body's Flows as `scenario show` states them, each income carrying the label its tax section stores. */
function flowsOf(body: SetupEdit): ScenarioDocument["flows"] {
	const labels = new Map((body.tax?.labels ?? []).map((entry) => [entry.flow, entry.label]))
	return [
		...body.incomes.map((income) => ({
			id: income.id,
			kind: "income" as const,
			displayLabel: income.label,
			amount: income.amount,
			frequency: income.frequency,
			earned: income.earned,
			start: body.asOf,
			...(labels.get(income.id) === undefined ? {} : { label: labels.get(income.id) }),
		})),
		...body.costs.map((cost) => ({
			id: cost.id,
			kind: "expense" as const,
			displayLabel: cost.label,
			amount: cost.amount,
			frequency: cost.frequency,
			start: body.asOf,
		})),
	]
}

/** A Snapshot whose "My plan" holds the answers, optionally a stored tax profile and the projection's tax years. */
export function taxSnapshot(
	body: SetupEdit,
	options: {
		readonly tax?: TaxProfile | null
		readonly taxYears?: readonly TaxYear[]
		readonly accounts?: readonly LedgerAccount[]
		readonly contentHash?: string
		readonly householdHash?: string
	} = {},
): Snapshot {
	const base = planLedger({
		...(options.accounts === undefined ? {} : { accounts: options.accounts }),
		parts: {
			household: setupHousehold(body),
			flows: flowsOf(body),
			...(options.contentHash === undefined ? {} : { contentHash: options.contentHash }),
			...(options.householdHash === undefined ? {} : { householdHash: options.householdHash }),
		},
	})
	const read = base.reads.documents[SETUP_PLAN_NAME]
	if (read?.ok === true && options.tax !== undefined) {
		read.data.scenario.tax = options.tax
		read.data.scenario.taxed = options.tax !== null
	}
	return {
		...base,
		reads: {
			...base.reads,
			projections: {
				[SETUP_PLAN_NAME]: {
					argv: [],
					ok: true as const,
					data: projectionRunFixture({ asOf: body.asOf, taxYears: [...(options.taxYears ?? [])] }),
				},
			},
		},
	}
}
