import type { Start, Step, Verdict } from "./scenario-types"

export type LogRef = { readonly log: string }

/** A start as written: its log is a reference, expanded only when the device runs. */
export type DefStart = Omit<Start, "log"> & { readonly log: LogRef }

/** A step as written: a log step may name its log instead of holding its entries. */
export type DefStep = Step | { readonly relay: "log"; readonly entries: LogRef }

/** A scenario as written: log references kept, and the verdicts written by hand. */
export type Definition = {
	readonly id: string
	readonly threat: string
	readonly description: string
	readonly start: DefStart
	readonly steps: readonly DefStep[]
	readonly verdicts: readonly (readonly Verdict[])[]
	readonly keeps?: readonly string[]
	/** The end state must hold no records: the space was deleted by its owner. */
	readonly clears?: boolean
}
