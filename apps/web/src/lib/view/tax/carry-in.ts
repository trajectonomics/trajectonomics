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
	/** The CLI's sentence for a record the plan assumed empty, or null for one it stated. */
	readonly note: string | null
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
		note: null,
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
 * assumed record is kept even when empty, so its note shows. Nothing else is drawn when there is no such
 * record or nothing in it is above zero. Pure: the CLI's strings are never added.
 */
export function currentCarryIn(
	records: readonly CarryInRecord[],
	year: TaxYear | null,
	asOf: boolean,
	asOfDate: string,
): readonly CarryInRow[] {
	if (!asOf || year === null) return []
	const record = records.find((one) => one.levy === year.levy && one.periodStart === year.from)
	if (record === undefined) return []
	const row = rowOf(record)
	const note =
		record.source === "assumed"
			? `No income before ${asOfDate} is counted in the ${year.from.slice(0, 4)} tax year.`
			: null
	const shown: CarryInRow = {
		...row,
		note,
		prepaid: isAboveZero(record.prepaid) ? record.prepaid : null,
		tallies: row.tallies.filter((tally) => isAboveZero(tally.amount)),
	}
	return shown.tallies.length === 0 && shown.prepaid === null && shown.note === null ? [] : [shown]
}
