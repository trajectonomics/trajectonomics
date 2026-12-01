import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import type { PersonNames } from "../../lib/view/item-names"
import type { Jump } from "../../lib/view/milestones/jumps"
import type { FocusView } from "../../lib/view/overview/focus"
import type { FocusLine } from "../../lib/view/overview/focus-chart-axis"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"

/** The marker's month, range, in-flight draft and picked row; absent while a What-if lens owns the line. */
export interface Marker {
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
	/** The plan's reached Milestones, drawn as dots and used for pointer snapping. */
	jumps: readonly Jump[]
	/** The chips below the chart: the reached Milestones, then the stop and end-of-plan flags. */
	chips: readonly Jump[]
}

export interface FocusChartProps {
	focus: FocusView
	line: FocusLine
	run: ProjectionRun | null
	people: PersonNames
	marker?: Marker | null | undefined
}
