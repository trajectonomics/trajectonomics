/** The figure step Tax's picture states after a save (design H §3): the first full year's due per Return, read from
 * the Snapshot's "My plan" projection. Pure: no figure is added up, and a due of "0.00" is "no tax". */
import type { Snapshot } from "../../contract"
import { formatMoney } from "../../format/money"
import type { IncomeBar } from "../tax/income-bar"
import { incomeBar } from "../tax/income-bar"
import { SETUP_PLAN_NAME } from "./setup"
import type { TaxModel } from "./tax-types"
import { TAX_WORDS, taxDue, taxIn, taxYearShort } from "./tax-words"
import { firstFullTaxYear } from "./tax-year"

/** One Return's row in the first full year: its name, the CLI's due, and the bar its walk draws. */
export interface TaxFigureRow {
	readonly key: string
	readonly person: string | null
	readonly name: string
	readonly due: string
	readonly noTax: boolean
	readonly bar: IncomeBar | null
	readonly currency: string
}

/** The first full tax year's figure: its line, each Return's row, the legend, and whether any Return owes nothing. */
export interface TaxFigure {
	readonly year: number
	/** The strip's line: "Ploy ฿475 · Ton no tax", or "Tax 2027: ฿475" for one Return. */
	readonly short: string
	readonly line: string
	readonly rows: readonly TaxFigureRow[]
	readonly legend: readonly string[]
	readonly mayFile: boolean
	readonly summary: readonly string[]
}

/** One row's exact words for the screen reader: "Ploy ฿475.00", or "Ton no tax". */
function exactWords(row: TaxFigureRow): string {
	return `${row.name} ${row.noTax ? TAX_WORDS.taxNoTax : `฿${formatMoney(row.due)}`}`
}

/** One row's printed due: "฿475", or "no tax". */
function dueWords(row: TaxFigureRow): string {
	return row.noTax ? TAX_WORDS.taxNoTax : `฿${taxDue(row.due)}`
}

/** The plan's first full tax year, its due per Return, and the short line the picture states. */
export function taxFigure(snapshot: Snapshot, model: TaxModel): TaxFigure | null {
	const read = snapshot.reads.projections[SETUP_PLAN_NAME]
	if (read?.ok !== true) return null
	const full = firstFullTaxYear(read.data.taxYears, read.data.asOf)
	if (full === null) return null
	const year = Number(full.from.slice(0, 4))
	const rows = full.years.map((row): TaxFigureRow => {
		const ret =
			row.filer === undefined
				? model.returns[0]
				: (model.returns.find((one) => one.person === row.filer) ?? model.returns[0])
		return {
			key: `${row.levy}:${row.from}:${row.filer ?? ""}`,
			person: row.filer ?? ret?.person ?? null,
			name: ret?.name ?? row.filer ?? "",
			due: row.due,
			noTax: row.due === "0.00",
			bar: row.walk === undefined ? null : incomeBar(row.walk, row.due),
			currency: read.data.currency,
		}
	})
	const mayFile = rows.some((row) => row.noTax)
	const owes = rows.some((row) => !row.noTax)
	const one = rows.length === 1 ? (rows[0] ?? null) : null
	const short =
		one === null
			? rows.map((row) => `${row.name} ${dueWords(row)}`).join(" · ")
			: `${taxYearShort(year)}: ${dueWords(one)}`
	const line = `${taxIn(year)} · ${rows.map((row) => `${row.name} ${dueWords(row)}`).join(" · ")}`
	const legend = TAX_WORDS.taxLegend.filter((word) => word !== TAX_WORDS.taxLegend[3] || owes)
	return {
		year,
		short,
		line,
		rows,
		legend,
		mayFile,
		summary: [
			`${taxIn(year)}: ${rows.map(exactWords).join(" · ")}`,
			...(mayFile ? [TAX_WORDS.taxMayFile] : []),
		],
	}
}
