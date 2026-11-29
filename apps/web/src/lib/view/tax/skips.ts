/**
 * The steps a person skipped on the Tax page, kept in this browser and never in a Scenario
 * ([ADR 0045](../../../../docs/adr/0045-tax-steps-and-their-skips-live-in-this-browser.md)). Pure.
 */
export const TAX_SKIPS_KEY = "traj.taxSkips"

/** A skip key is an id and a step key joined by a pipe; both come from the view model. */
const MAX_KEY = 300
const MAX_KEPT = 500

/** The skip keys of text the browser holds, or none when the text is not a list of short strings. */
export function parseSkips(raw: string | null): ReadonlySet<string> {
	if (raw === null) return new Set()
	let value: unknown
	try {
		value = JSON.parse(raw)
	} catch {
		return new Set()
	}
	if (
		!Array.isArray(value) ||
		!value.every((key) => typeof key === "string" && key.length <= MAX_KEY)
	)
		return new Set()
	return new Set(value as string[])
}

/** The keys in the order they were skipped, newest last, capped at 500. */
export function serializeSkips(keys: ReadonlySet<string>): string {
	return JSON.stringify([...keys].slice(-MAX_KEPT))
}

/** Adds or removes one key, leaving the old set alone; a re-added key becomes the newest. */
export function withSkip(
	keys: ReadonlySet<string>,
	key: string,
	skipped: boolean,
): ReadonlySet<string> {
	const next = new Set(keys)
	next.delete(key)
	if (skipped) next.add(key)
	return next
}

/** The address of one step's skip in one plan. */
export function skipKey(planKey: string, stepKey: string): string {
	return `${planKey}|${stepKey}`
}

/** The steps still on the card, the skipped ones, and the done count over the shown ones. */
export interface SplitSkipped<T> {
	readonly shown: T[]
	readonly skipped: T[]
	readonly done: number
	readonly total: number
	readonly progress: number
}

/** Splits the steps on the skips of one plan. A done step is never skipped, and the figures count shown steps only. */
export function splitSkipped<T extends { key: string; state: "todo" | "done" }>(
	steps: readonly T[],
	skips: ReadonlySet<string>,
	planKey: string,
): SplitSkipped<T> {
	const shown: T[] = []
	const skipped: T[] = []
	let done = 0
	for (const step of steps) {
		if (step.state === "done") {
			shown.push(step)
			done += 1
		} else if (skips.has(skipKey(planKey, step.key))) skipped.push(step)
		else shown.push(step)
	}
	return {
		shown,
		skipped,
		done,
		total: shown.length,
		progress: shown.length === 0 ? 0 : done / shown.length,
	}
}
