/** Step Tax's picture types (design H §3): the echo before a save, the figure after one, and the summary a screen
 * reader reads. Pure: the model's values, placed. */
import type { TaxFigure } from "./tax-figure"
import type { ScenePerson } from "./you-scene"

/** One adult's claim chips, drawn under their avatar. */
export interface TaxChips {
	readonly person: string
	readonly name: string
	readonly chips: readonly string[]
}

/** One adult's income echoes, drawn under their name: "Salary ฿30,000/mo". */
export interface TaxIncomeEcho {
	readonly person: string
	readonly lines: readonly string[]
}

/** One dashed line from a Return's income to the Tax box, and the words that say what Next adds. */
export interface TaxLine {
	readonly key: string
	readonly name: string
	readonly text: string
}

/** The echo before a save: the ring, the filing tag, the income echoes, the claim chips and one line per Return. */
export interface TaxEcho {
	readonly ring: boolean
	readonly tag: string | null
	readonly chips: readonly TaxChips[]
	readonly incomes: readonly TaxIncomeEcho[]
	readonly lines: readonly TaxLine[]
	/** The Tax box's word, or null when the plan has no income and will write no tax. */
	readonly tax: string | null
}

/** The whole picture: its echo, the after-save figure, and the summary a screen reader reads. */
export interface TaxScene {
	readonly echo: TaxEcho
	readonly figure: TaxFigure | null
	readonly people: readonly ScenePerson[]
	readonly summary: readonly string[]
}
