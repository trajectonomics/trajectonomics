import { z } from "zod"
import { dateString } from "./date"
import { integer } from "./integer"
import { money } from "./money"
import { personAges } from "./person-age"
import { reportingTableOptions } from "./projection-reporting-tables"
import {
	balanceRow,
	estateLineRow,
	estateRow,
	feeRow,
	liabilityRow,
	milestoneRow,
	monthlyRow,
	paidOffRow,
	spendingRuleRow,
	transferRow,
} from "./projection-rows"
import { cashflowTotalRow } from "./projection-totals"

/** One annual row: the roll-up of a year, with its real net worth measured at a monthly row. */
const annualRow = z.strictObject({
	index: integer,
	from: dateString,
	to: dateString,
	ages: personAges,
	openingNetWorth: money,
	closingNetWorth: money,
	income: money,
	// Present only when the Scenario declares a withdrawal Flow (cli ADR-0059).
	withdrawals: money.optional(),
	// Each present only when declared (cli ADR-0067): payouts are inside `income`, the others outside it.
	payouts: money.optional(),
	employerContributions: money.optional(),
	fees: money.optional(),
	// Money moved between the plan's own Accounts, outside every other figure; present only when the Scenario declares a transfer Flow (cli ADR-0070).
	transfers: money.optional(),
	expense: money,
	contributions: money,
	unfundedContributions: money,
	interest: money,
	unmet: money,
	partial: z.boolean(),
	realNetWorth: z.strictObject({ date: dateString, amount: money }),
})

/**
 * One line of an Annual roll-up's cash flow (cli ADR-0058): its source `group`, the names it carries
 * and its amount, a decimal string at the Currency's scale. A settlement keeps its sign.
 */
export const cashflowRow = z.strictObject({
	index: integer,
	from: dateString,
	to: dateString,
	group: z.enum([
		"income",
		"payout",
		"prepaid",
		"settlement",
		"expense",
		"category",
		"contribution",
		"unfunded",
		"employer",
		"withdrawal",
		"drawn",
		"surplus",
		"unmet",
	]),
	id: z.string().nullable(),
	account: z.string().nullable(),
	category: z.string().nullable(),
	amount: money,
	// A drawn line's position in `cashflow.withdraw`; present only when the list declares a Reserve floor (cli ADR-0070, sim ADR 0030).
	entry: integer.optional(),
})

/**
 * The projection's tables: the annual roll-up always, the monthly rows only with `--monthly`, the cash
 * flow, its section totals and the transfers only with `--breakdown`; its Reporting years and the months of
 * one only with `--breakdown-years` and `--breakdown-months` (cli ADR-0086). The loans only with `--liabilities`, each Account's
 * value only with `--accounts`, each fee Account's charges only when an Account carries a fee, each spending rule's years only with `--spending`, the estate and its lines only with `--estate`, and the milestones
 * only when the Scenario declares them.
 */
export const projectionTables = z.array(
	z.discriminatedUnion("name", [
		z.strictObject({ name: z.literal("annual"), count: integer, rows: z.array(annualRow) }),
		z.strictObject({ name: z.literal("monthly"), count: integer, rows: z.array(monthlyRow) }),
		z.strictObject({ name: z.literal("cashflow"), count: integer, rows: z.array(cashflowRow) }),
		z.strictObject({
			name: z.literal("cashflowTotals"),
			count: integer,
			rows: z.array(cashflowTotalRow),
		}),
		// The Reporting tables of cli ADR-0086, in the order the run states them (web ADR 0036).
		...reportingTableOptions,
		z.strictObject({ name: z.literal("transfers"), count: integer, rows: z.array(transferRow) }),
		z.strictObject({ name: z.literal("liabilities"), count: integer, rows: z.array(liabilityRow) }),
		z.strictObject({ name: z.literal("paidOff"), count: integer, rows: z.array(paidOffRow) }),
		z.strictObject({ name: z.literal("balances"), count: integer, rows: z.array(balanceRow) }),
		z.strictObject({ name: z.literal("fees"), count: integer, rows: z.array(feeRow) }),
		z.strictObject({
			name: z.literal("spendingRules"),
			count: integer,
			rows: z.array(spendingRuleRow),
		}),
		z.strictObject({ name: z.literal("estate"), count: integer, rows: z.array(estateRow) }),
		z.strictObject({
			name: z.literal("estateLines"),
			count: integer,
			rows: z.array(estateLineRow),
		}),
		z.strictObject({
			name: z.literal("milestones"),
			count: integer,
			rows: z.array(milestoneRow),
		}),
	]),
)
export type ProjectionTables = z.infer<typeof projectionTables>
