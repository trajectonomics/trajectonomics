import type { ProjectionRun, Read } from "../../contract"
import { formatDate } from "../../format/date"
import { agesText } from "../household/model"
import { NO_PEOPLE, type PersonNames } from "../item-names"
import {
	EMPLOYER_NOTE,
	EMPLOYER_SECTION,
	SECTIONS,
	type SectionDirection,
	sectionDirection,
} from "./cashflow-sections"

export type { SpanPick } from "./cashflow-reporting"
export { hasReporting, spanPickedKey } from "./cashflow-reporting"

/**
 * The Cash flow page's view model. Pure: it groups the lines and section totals the CLI gives
 * (`projection run --breakdown`, cli ADR-0058 and its addendum), and never adds, subtracts or nets a
 * money figure. A total on the page is the CLI's `cashflowTotals` row, and a line is a `cashflow` row.
 */

type Table = ProjectionRun["tables"][number]

/** `Pick` by another name: this module's exported `Pick` is the band a person picked. */
type Fields<T, K extends keyof T> = { [P in K]: T[P] }

/** A full `cashflow` row of an Annual roll-up, as the CLI states it, for fixtures that fill the table. */
export type CashflowRow = Extract<Table, { name: "cashflow" }>["rows"][number]
/** A full `cashflowTotals` row of an Annual roll-up, as the CLI states it, for fixtures that fill the table. */
export type CashflowTotalRow = Extract<Table, { name: "cashflowTotals" }>["rows"][number]

/**
 * One line of cash flow, as the CLI states it: an Annual roll-up's `cashflow` row or a Reporting year's or month's
 * row. Only the fields both state, so a span and a roll-up use the same view model (web ADR 0036).
 */
export type CashflowLine = Fields<
	CashflowRow,
	"group" | "id" | "account" | "category" | "amount" | "entry"
>

/** One section total, as the CLI states it: an Annual `cashflowTotals` row or a Reporting totals row. */
export type CashflowTotal = Fields<CashflowTotalRow, "total" | "amount">

/** One Annual roll-up: its span, its ages and partial mark, with its own lines and section totals. */
export interface Rollup {
	readonly index: number
	readonly from: string
	readonly to: string
	readonly partial: boolean
	readonly ages: readonly { readonly person: string; readonly age: number }[]
	readonly lines: readonly CashflowLine[]
	readonly totals: readonly CashflowTotal[]
}

/**
 * One part of a section: its sub-heading, if the CLI's lines of the section come in two sets, and the
 * lines of that part. A section's parts are each a full view of its total, so they are never added up.
 */
export interface SectionPart {
	readonly heading: string | null
	readonly lines: readonly CashflowLine[]
}

/** One section of the table: its total's name, the CLI's amount for it, and its parts in the order drawn. */
export interface Section {
	readonly total: CashflowTotal["total"] | typeof EMPLOYER_SECTION
	readonly amount: string | null
	/** Why the section has no total, when it is not part of the cash: the employer's money goes straight into an account. */
	readonly note: string | null
	/** Whether the CLI's money moves into cash or out of it, which the page says with a colour and the total's words. */
	readonly direction: SectionDirection
	readonly parts: readonly SectionPart[]
}

/** Whether a Read carries the cash flow table, which only a run with `--breakdown` has. The navigation lists the page only then. */
export function hasCashflow(read: Read<ProjectionRun> | undefined): boolean {
	return read?.ok === true && read.data.tables.some((table) => table.name === "cashflow")
}

/** The Annual roll-ups of a run, in order, each with its lines and totals. Empty without an annual table. */
export function rollupsOf(run: ProjectionRun): Rollup[] {
	const annual = run.tables.find((table) => table.name === "annual")
	if (annual?.name !== "annual") return []
	const lines = run.tables.flatMap((table) => (table.name === "cashflow" ? table.rows : []))
	const totals = run.tables.flatMap((table) => (table.name === "cashflowTotals" ? table.rows : []))
	return annual.rows.map((row) => ({
		index: row.index,
		from: row.from,
		to: row.to,
		partial: row.partial,
		ages: row.ages,
		lines: lines.filter((line) => line.index === row.index),
		totals: totals.filter((total) => total.index === row.index),
	}))
}

/** A band the person picked, with the index of the roll-up it was picked in. */
export interface Pick {
	readonly index: number
	readonly key: string
}

/** The key of the band picked in the roll-up shown, or null when the pick was made in another year. */
export function pickedKey(pick: Pick | null, index: number | undefined): string | null {
	return pick !== null && pick.index === index ? pick.key : null
}

/** A year's label, as the What-if panel names it: its span, its household's ages, and a mark for a partial year. */
export function yearLabel(rollup: Rollup, people: PersonNames = NO_PEOPLE): string {
	const ages = agesText(rollup.ages, people)
	return [
		`${formatDate(rollup.from)} to ${formatDate(rollup.to)}`,
		ages === "" ? null : `ages ${ages}`,
		rollup.partial ? "partial year" : null,
	]
		.filter((part): part is string => part !== null)
		.join(", ")
}

/** The sections of a roll-up: each with the CLI's total for it, and its parts, whose lines keep the CLI's order. The employer's section shows only when it has lines. */
export function sectionsOf(rollup: Fields<Rollup, "lines" | "totals">): Section[] {
	return SECTIONS.map((section) => ({
		total: section.total,
		amount: rollup.totals.find((total) => total.total === section.total)?.amount ?? null,
		note: section.total === EMPLOYER_SECTION ? EMPLOYER_NOTE : null,
		direction: sectionDirection(section.total),
		parts: section.parts.map((part) => ({
			heading: part.heading,
			lines: part.groups.flatMap((group) => rollup.lines.filter((line) => line.group === group)),
		})),
	})).filter(
		(section) =>
			section.total !== EMPLOYER_SECTION || section.parts.some((part) => part.lines.length > 0),
	)
}
