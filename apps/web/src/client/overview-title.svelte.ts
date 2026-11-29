/** Home's tab title (web ADR 0033): the greeting with the draft's offset, or the plain one under a lens. */
import type { Snapshot } from "../lib/contract"
import { greetingOf } from "../lib/view/overview/greeting"
import { homePlan } from "../lib/view/overview/scenario"
import { monthsBetween } from "../lib/view/viewing-date/month"
import { type ViewingRange, viewingMonth, viewingRange } from "../lib/view/viewing-date/range"
import { whatIfSession } from "./what-if.svelte.js"

export interface OverviewHeading {
	readonly greeting: string
	readonly underLens: boolean
}

/**
 * The greeting follows a draft month, but a lens on the selected plan owns the line: then the marker is hidden
 * and the title carries no offset.
 */
export function overviewHeading(
	snapshot: Snapshot | null,
	scenario: string,
	at: string,
	draftMonth: string | null,
): OverviewHeading {
	const plan = snapshot === null ? null : homePlan(snapshot, scenario)
	const underLens = plan !== null && whatIfSession.lensFor(plan) !== null
	const range: ViewingRange | null = snapshot === null ? null : viewingRange(snapshot.params)
	const shown = draftMonth ?? (range === null ? null : viewingMonth(at, range))
	const offset =
		underLens || shown === null || range === null ? 0 : monthsBetween(range.asOf, shown)
	return { greeting: greetingOf(snapshot, offset), underLens }
}
