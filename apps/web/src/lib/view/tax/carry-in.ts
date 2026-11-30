import type { CarryInRecord, TaxYear } from "../../contract"
import { formatDate, isAboveZero } from "../../format"

/** One Carry-in record as the page echoes it: where its tallies came from and what was prepaid. */
export interface CarryInRow {
	readonly key: string
	readonly levy: string
	readonly periodStart: string
	readonly source: string
	/** Null when the CLI stated no prepayment, so the page draws no Prepaid line. */
	readonly prepaid: string | null
	readonly tallies: readonly CarryInTally[]
}

/** One tallied class of a record: its label, the basis it tallies under and its amount. */
export interface CarryInTally {
	readonly key: string
	readonly label: string
	readonly basis: string
	readonly amount: string
}

/** One record as a row, with the CLI's figures kept as its strings. */
function rowOf(record: CarryInRecord): CarryInRow {
	return {
		key: `${record.levy}-${record.periodStart}`,
		levy: record.levy,
		periodStart: formatDate(record.periodStart),
		source: record.source,
		prepaid: record.prepaid,
		tallies: record.tallies.map((tally) => ({
			key: `${record.levy}-${record.periodStart}-${tally.label}`,
			label: tally.label,
			basis: tally.basis,
			amount: tally.amount,
		})),
	}
}

/** The Carry-in records a projection echoes, as table rows. */
export function carryInRows(records: readonly CarryInRecord[]): readonly CarryInRow[] {
	return records.map(rowOf)
}

/**
 * The one Carry-in record the Tax page shows: the year on screen holds the As-of, and the record's levy and
 * period start name that year. Only its non-zero lines are kept; a zero prepayment has no line at all. An
 * assumed record is kept even when empty, so its source shows; the CLI's sentence for it reaches the page
 * with every other note. Nothing else is drawn when there is no such record or nothing in it is above zero.
 * Pure: the CLI's strings are never added.
 */
export function currentCarryIn(
	records: readonly CarryInRecord[],
	year: TaxYear | null,
	asOf: boolean,
): readonly CarryInRow[] {
	if (!asOf || year === null) return []
	const record = records.find((one) => one.levy === year.levy && one.periodStart === year.from)
	if (record === undefined) return []
	const row = rowOf(record)
	const shown: CarryInRow = {
		...row,
		prepaid: isAboveZero(record.prepaid) ? record.prepaid : null,
		tallies: row.tallies.filter((tally) => isAboveZero(tally.amount)),
	}
	const empty = shown.tallies.length === 0 && shown.prepaid === null
	return empty && record.source !== "assumed" ? [] : [shown]
}
