/**
 * Step Stop's form lines (design PR 12 §3.3): the FI, no-work and early warnings, the couple line, and the problem an
 * out-of-range stored age leaves. Pure: dates the CLI or the person stated, no money.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { formatMonth } from "../../format/date"
import { displayName } from "./avatar"
import { ageAtMonthEnd, earnsFromWork, type StopChoice, stopMonth } from "./stop"
import { type fiOf, lifeEndsOf } from "./stop-read"
import { earlyWarning, fiHint, partnerEndsBefore, partnerSameMonth, STOP_WORDS } from "./stop-words"
import { partnerOf, type SetupPerson } from "./you"

/** The FI hint: the CLI's month when its age is offered, the not-reached line when it is past the last choice. */
export function hintOf(
	body: SetupBody,
	fi: ReturnType<typeof fiOf>,
	fiAge: number | null,
	choices: readonly StopChoice[],
): string | null {
	if (!body.incomes.some((income) => income.earned)) return STOP_WORDS.noWorkHint
	if (fi === null) return null
	if (fi.reachable !== true) return STOP_WORDS.notReachedHint
	if (fiAge === null) return null
	if (choices.some((choice) => choice.age === fiAge)) return fiHint(formatMonth(fi.fiDate))
	const last = choices[choices.length - 1]?.age
	return last !== undefined && fiAge > last ? STOP_WORDS.notReachedHint : null
}

/** The early warning: the chosen month is before the CLI's FI month. */
export function earlyOf(
	holder: SetupPerson | null,
	fi: ReturnType<typeof fiOf>,
	selected: number | null,
): string | null {
	if (holder === null || selected === null || fi?.reachable !== true) return null
	return stopMonth(holder.born, selected) < fi.fiDate.slice(0, 7)
		? earlyWarning(formatMonth(fi.fiDate))
		: null
}

/** The couple line: a partner who earns stops the same month, or their plan ends first. */
export function coupleOf(
	body: SetupBody,
	snapshot: Snapshot,
	holder: SetupPerson | null,
	selected: number | null,
): string | null {
	const partner = partnerOf(body.people)
	if (partner === null || holder === null || selected === null) return null
	if (!earnsFromWork(body, partner.id)) return null
	const month = stopMonth(holder.born, selected)
	const end =
		lifeEndsOf(snapshot).get(partner.id)?.slice(0, 7) ??
		stopMonth(partner.born, partner.lifeExpectancy)
	return end <= month
		? partnerEndsBefore(displayName(partner))
		: partnerSameMonth(displayName(partner), ageAtMonthEnd(partner.born, month))
}

/** The problem a stored age outside the offered range leaves, or null. */
export function problemOf(choices: readonly StopChoice[], selected: number | null): string | null {
	const out = choices.find((choice) => choice.age === selected)?.out
	return out === "passed"
		? STOP_WORDS.passedProblem
		: out === "pastLife"
			? STOP_WORDS.pastLifeProblem
			: null
}
