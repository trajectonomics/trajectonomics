import type { ChanceFocus } from "./focus"

/**
 * The words of the focus point's "how" disclosure. Every figure is one the CLI or `chanceFocusView`
 * already states as a string: no money or count is computed here.
 */
export function chanceHowWords(focus: ChanceFocus, seed: string): string {
	return `openretire runs this plan through ${focus.paths} market paths. Each path draws a return for every year from the return model, from seed ${seed}, so the same plan always gives the same answer. A path succeeds when the money lasts to ${focus.endYear}. ${focus.succeeded} of ${focus.paths} did, so the chance is ${focus.share}.`
}
