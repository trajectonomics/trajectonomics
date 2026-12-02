/**
 * The Stop form's model (design PR 12 §3.3): the ages offered, the default the page selects, the FI and couple lines,
 * the problem an out-of-range stored age leaves, and the timeline built from the same answer. Pure.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { displayName } from "./avatar"
import { fiStopAge, type StopChoice, stopChoices, stopDefault } from "./stop"
import { coupleOf, earlyOf, hintOf, problemOf } from "./stop-model-lines"
import { stopTimelineOf } from "./stop-model-timeline"
import { fiOf } from "./stop-read"
import type { StopTimeline } from "./stop-timeline"
import { STOP_WORDS, stopLabelCouple } from "./stop-words"
import { holderOf, partnerOf } from "./you"

/** Everything step Stop's form and picture state. */
export interface StopModel {
	readonly holder: { readonly id: "me"; readonly born: string; readonly name: string }
	readonly choices: readonly StopChoice[]
	readonly selected: number | null
	readonly label: string
	readonly hint: string | null
	readonly early: string | null
	readonly couple: string | null
	readonly problem: string | null
	readonly noChoice: boolean
	readonly timeline: StopTimeline
}

/** The form and picture of one stored save and the visit's chosen age. */
export function stopModel(body: SetupBody, snapshot: Snapshot, draft: number | null): StopModel {
	const holder = holderOf(body.people)
	const stored = body.stopAge
	const choices = holder === null ? [] : stopChoices(holder, snapshot.params.asOf, stored)
	const fi = fiOf(snapshot)
	const fiAge = fi === null || holder === null ? null : fiStopAge(fi, holder.born)
	const selected = draft ?? stopDefault(choices, stored, fiAge)
	return {
		holder: {
			id: "me",
			born: holder?.born ?? "",
			name: holder === null ? "" : displayName(holder),
		},
		choices,
		selected,
		label:
			partnerOf(body.people) === null
				? STOP_WORDS.stopLabelSingle
				: stopLabelCouple(holder?.name ?? ""),
		hint: hintOf(body, fi, fiAge, choices),
		early: earlyOf(holder, fi, selected),
		couple: coupleOf(body, snapshot, holder, selected),
		problem: problemOf(choices, selected),
		noChoice: choices.length === 0,
		timeline: stopTimelineOf(body, snapshot, holder, selected, draft),
	}
}
