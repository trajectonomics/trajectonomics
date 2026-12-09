import type { Journey } from "./journey"
import { openjotAndCli } from "./steps-cli"

/**
 * A phone with OpenJot's default categories joins from OpenRetire with nothing to review: both
 * default "Other" categories (`cat_other_spend` and `cat_other_in`) arrive, and the join holds
 * nothing back. Not in `index.ts` until #1558 is fixed.
 */
export const openjotDefaultBooksJoinOpenretire: Journey = {
	name: "openjot-default-books-join-openretire",
	async run(world) {
		await openjotAndCli(world, { renameOtherIncome: false })
	},
}
