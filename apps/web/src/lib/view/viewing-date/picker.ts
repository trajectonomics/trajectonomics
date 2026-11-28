/**
 * The month picker's model (web ADR 0033): the year and the month its two selects show, every year of the range,
 * and the chosen year's months, each disabled when the range does not hold it. Integers on text only, no `Date`.
 */
import { type ViewingRange, viewingMonth } from "./range"

/** The month names the Month select lists, January first. */
const MONTH_NAMES: readonly string[] = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
]

/** One month the picker offers: its select value, its short name, and whether the range holds it in the chosen year. */
export interface PickerMonth {
	readonly value: string
	readonly label: string
	readonly disabled: boolean
}

/** One year the picker offers: the value its select holds and the text it shows. */
export interface PickerYear {
	readonly value: string
	readonly label: string
}

/** Everything the picker draws for one month: its two values, the range's years, and the chosen year's months. */
export interface PickerModel {
	readonly monthValue: string
	readonly yearValue: string
	readonly months: readonly PickerMonth[]
	readonly years: readonly PickerYear[]
	/** Whether the month is not the As-of month, so the Today button shows. */
	readonly moved: boolean
}

/** A number as the two digits a month's value takes. */
function pad(number: number): string {
	return String(number).padStart(2, "0")
}

/**
 * The picker's model for a month inside a range: the month and year on its selects, a year for every year the range
 * touches, and Jan to Dec of the chosen year, a month outside the range's ends disabled.
 */
export function pickerModel(month: string, range: ViewingRange): PickerModel {
	const yearValue = month.slice(0, 4)
	const monthValue = month.slice(5, 7)
	const years: PickerYear[] = []
	const last = Number(range.last.slice(0, 4))
	for (let year = Number(range.first.slice(0, 4)); year <= last; year++) {
		const value = String(year).padStart(4, "0")
		years.push({ value, label: value })
	}
	const months = MONTH_NAMES.map((label, index) => {
		const value = pad(index + 1)
		const text = `${yearValue}-${value}`
		return { value, label, disabled: text < range.first || text > range.last }
	})
	return { monthValue, yearValue, months, years, moved: month !== range.asOf }
}

/**
 * The month a chosen year and month make, clamped to the range: a year before the first month lands on the first,
 * and one after the last on the last.
 */
export function pickMonth(year: string, monthNumber: string, range: ViewingRange): string {
	return viewingMonth(`${year}-${monthNumber.padStart(2, "0")}`, range)
}
