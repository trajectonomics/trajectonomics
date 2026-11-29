import { waterfallConnectors as connect, waterfallLayout } from "../../chart/waterfall"
import type { CashflowFocus } from "./focus"
import { waterfallEntries } from "./waterfall-entries"

export type {
	WaterfallColumn,
	WaterfallConnector,
	WaterfallKind,
} from "../../chart/waterfall-types"

/** One Reporting span's waterfall: the generic layout over the Cash flow entries. */
export function waterfallColumns(focus: CashflowFocus, width: number, height: number) {
	return waterfallLayout(waterfallEntries(focus), width, height, { short: focus.short }).columns
}

export function waterfallConnectors(columns: Parameters<typeof connect>[0]) {
	return connect(columns)
}
