import raw from "./testers.json" with { type: "json" }

/**
 * The committed tester snapshot: how many testers OpenJot needs before it can go on the Play Store,
 * how many have joined, and the date the count was read. It is bumped by editing `testers.json`, never
 * by a live read: the Site is static and the app's own database is not a page's source.
 */
export interface TesterSnapshot {
	/** The testers the Play Store needs, which the owner set at 30. */
	readonly goal: number
	/** The testers who have installed and used OpenJot, counted by hand. */
	readonly current: number
	/** The date the count was last read, so a stale snapshot says so. */
	readonly asOf: string
}

/** The progress one page prints: the two counts, the rest of the way, and the bar's share. */
export interface TesterProgress {
	readonly current: number
	readonly goal: number
	/** Testers still needed: never below zero, even once the goal is passed. */
	readonly remaining: number
	/** The bar's width, a whole percent from 0 to 100, so the bar starts at zero and fills. */
	readonly percent: number
	readonly isGoalReached: boolean
}

/** The progress a snapshot states, with every derived figure held to its range. */
export function testerProgress(snapshot: TesterSnapshot): TesterProgress {
	const goal = Math.max(0, Math.trunc(snapshot.goal))
	const current = Math.max(0, Math.trunc(snapshot.current))
	return Object.freeze({
		current,
		goal,
		remaining: Math.max(0, goal - current),
		percent: goal === 0 ? 0 : Math.min(100, Math.round((Math.min(current, goal) / goal) * 100)),
		isGoalReached: current >= goal,
	})
}

/**
 * The words a template carries, with the snapshot's counts filled in. A template names `{current}`,
 * `{goal}` and `{remaining}`; any other braces stay as they are, so a typo shows on the page.
 */
export function testerWords(template: string, progress: TesterProgress): string {
	return template
		.replaceAll("{current}", String(progress.current))
		.replaceAll("{goal}", String(progress.goal))
		.replaceAll("{remaining}", String(progress.remaining))
}

/** The committed snapshot, the one place the tester count lives. */
export const TESTERS: TesterSnapshot = Object.freeze({
	goal: raw.goal,
	current: raw.current,
	asOf: raw.asOf,
})

/** The progress the committed snapshot states, which the OpenJot hero prints. */
export const TESTER_PROGRESS: TesterProgress = testerProgress(TESTERS)
