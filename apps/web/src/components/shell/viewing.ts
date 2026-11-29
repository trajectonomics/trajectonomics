import type { JumpOption } from "../../lib/view/viewing-date/jump"

/** The viewing-date menu's values, built by the layout from the Snapshot and the address. */
export interface Viewing {
	readonly closed: string
	readonly current: string
	readonly matches: (text: string) => readonly JumpOption[]
	readonly onPick: (month: string) => unknown
}
