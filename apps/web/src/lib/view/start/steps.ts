/** One step of the six-step setup, in the order the setup asks it. */
export type StartStep = "you" | "work" | "spending" | "have" | "tax" | "stop"

/** The six steps in order, which the step bar and the resume rule walk. */
export const START_STEPS: readonly StartStep[] = ["you", "work", "spending", "have", "tax", "stop"]

/** The final screen's own path, which Stop's Next opens. */
export const LIFE_PATH = "/start/life/"

/** One step's path, its short name and its heading. */
export interface StartStepWords {
	readonly path: string
	readonly label: string
	readonly heading: string
	/** What the step's primary link says. */
	readonly nextLabel: string
}

/** Every step's words, from the design's step headings and primary buttons (design A and H §1). */
export const START_STEP_WORDS: Readonly<Record<StartStep, StartStepWords>> = {
	you: {
		path: "/start/you/",
		label: "You",
		heading: "Who's in your plan?",
		nextLabel: "Next: work",
	},
	work: {
		path: "/start/work/",
		label: "Work",
		heading: "What do you do?",
		nextLabel: "Next: spending",
	},
	spending: {
		path: "/start/spending/",
		label: "Spending",
		heading: "What does life cost each month?",
		nextLabel: "Next: what you have",
	},
	have: {
		path: "/start/have/",
		label: "Have & owe",
		heading: "What do you have, and what do you owe?",
		nextLabel: "Next: tax",
	},
	tax: {
		path: "/start/tax/",
		label: "Tax",
		heading: "Let's check your tax",
		nextLabel: "Next: when you stop",
	},
	stop: {
		path: "/start/stop/",
		label: "Stop",
		heading: "When would you like to stop working?",
		nextLabel: "See my life",
	},
}

/** The path of a step's screen. */
export function stepPath(step: StartStep): string {
	return START_STEP_WORDS[step].path
}

/** A step's place in the order, counting from 1. */
export function stepNumber(step: StartStep): number {
	return START_STEPS.indexOf(step) + 1
}

/** The step before a step, or null on the first. */
export function previousStep(step: StartStep): StartStep | null {
	const index = START_STEPS.indexOf(step)
	return index <= 0 ? null : (START_STEPS[index - 1] ?? null)
}

/** The path the step's primary link goes to: the next step, or Your life after Stop. */
export function forwardPath(step: StartStep): string {
	const next = START_STEPS[START_STEPS.indexOf(step) + 1]
	return next === undefined ? LIFE_PATH : stepPath(next)
}
