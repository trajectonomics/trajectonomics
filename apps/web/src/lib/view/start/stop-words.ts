/** Step Stop's and Your life's own words and the echoes their pictures draw, spread into `words.ts`. */

/** The Stop and Your life strings, spread into `START_WORDS` so a screen reads one words object. */
export const STOP_WORDS = {
	stopLabelSingle: "Stop working at",
	notReachedHint: "No stop age lasts to your plan's end yet. 60 is a place to start.",
	noWorkHint: "Nobody in your plan earns from work, so nothing stops at this age.",
	passedProblem: "This age has already passed. Pick a later one.",
	pastLifeProblem: "This is after your plan ends. Pick an earlier age.",
	noChoiceLine: "Your plan ends before any stop age.",
	changeOnYou: "Change it on You",
	noStopYet: "No stop age yet.",
	chooseStop: "Choose when you stop",
	change: "Change",
	taxMissingLine: "No tax set up yet.",
	lifePanelWork: "Work",
	lifePanelSpending: "Spending",
	lifePanelHave: "Have & owe",
	lifePanelTax: "Tax",
	todayLabel: "Today",
	workSegment: "Work",
	freeSegment: "Free",
} as const

/** A couple's stop label: "Ploy's stop age", or "Your stop age" when the holder typed no name. */
export function stopLabelCouple(name: string): string {
	const plain = name.trim()
	return plain === "" ? "Your stop age" : `${plain}'s stop age`
}

/** One select option: "33 · Jun 2036". */
export function stopOption(age: number, month: string): string {
	return `${age} · ${month}`
}

/** A stored age whose month has already passed: "20 · passed". */
export function stopOptionPassed(age: number): string {
	return `${age} · passed`
}

/** A stored age past the plan's end: "95 · after your plan ends". */
export function stopOptionPastLife(age: number): string {
	return `${age} · after your plan ends`
}

/** The FI hint: "Your money lasts if you stop from Jun 2036." */
export function fiHint(month: string): string {
	return `Your money lasts if you stop from ${month}.`
}

/** The warning of a stop age before the FI date. */
export function earlyWarning(month: string): string {
	return `That's before ${month}. A later age keeps your money lasting.`
}

/** The partner's line when they stop the same month. */
export function partnerSameMonth(name: string, age: number): string {
	return `${name} stops work the same month, at ${age}.`
}

/** The partner's line when their plan ends before the household's stop month. */
export function partnerEndsBefore(name: string): string {
	return `${name}'s plan ends before then.`
}

/** The stop mark and the strip note: "Stop at 33 · Jun 2036". */
export function stopShort(age: number, month: string): string {
	return `Stop at ${age} · ${month}`
}

/** The FI mark: "Earliest stop · Jun 2036". */
export function fiMark(month: string): string {
	return `Earliest stop · ${month}`
}

/** The runs-out mark: "Runs out · Jun 2036". */
export function runsOutMark(month: string): string {
	return `Runs out · ${month}`
}

/** A lane's end label: "90 · 2093". */
export function endLabel(age: number, year: number): string {
	return `${age} · ${year}`
}

/** The sentence under the timeline when the money lasts to the horizon. */
export function lastsLine(year: number): string {
	return `Your money lasts to ${year}.`
}

/** The sentence under the timeline when the projection stops before the plan does. */
export function lastsAtLeastLine(year: number): string {
	return `Your money lasts at least to ${year}.`
}

/** The sentence under the timeline when the money runs out. */
export function runsOutLine(month: string): string {
	return `Runs out in ${month}. A later stop age is the next thing to try.`
}

/** One lane for a screen reader: "Ploy: work until 33, Jun 2036; plan to 90, 2093." */
export function laneSummary(
	name: string,
	stopAge: number,
	stopMonth: string,
	lifeAge: number,
	endYear: number,
): string {
	return `${name}: work until ${stopAge}, ${stopMonth}; plan to ${lifeAge}, ${endYear}.`
}

/** One lane for a screen reader when nothing stops on it. */
export function laneSummaryNoStop(name: string, lifeAge: number, endYear: number): string {
	return `${name}: plan to ${lifeAge}, ${endYear}.`
}

/** The FI line in the summary, the same sentence the form's hint states. */
export function fiSummary(month: string): string {
	return fiHint(month)
}

/** The run-out line in the summary. */
export function runsOutSummary(month: string): string {
	return `Runs out in ${month}.`
}

/** The summary's line when the projection stops before the plan does. */
export function lastsAtLeastSummary(year: number): string {
	return `Your money lasts at least to ${year}.`
}
