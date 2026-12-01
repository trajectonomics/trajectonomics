/** Whether a Return's card draws social security (design H §2): on a joint return, any adult it holds may qualify,
 * because the field states one amount for the return. Pure: the household, the filing and the incomes in. */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupFilingStatus } from "../../edit/setup-tax"
import { showsSocialSecurity } from "./tax-defaults"
import { jobOf } from "./tax-people"
import type { TaxIncomeView } from "./tax-types"

/** The adults a Return holds: both of a joint return, otherwise its own person. */
function returnAdults(
	body: SetupBody,
	person: string,
	status: SetupFilingStatus,
): readonly string[] {
	return status === "married_joint"
		? body.people.filter((one) => one.role !== "dependent").map((one) => one.id)
		: [person]
}

/** Whether a Return draws social security: any adult it holds has a 40(1) income and a job that is not government. */
export function socialFor(
	body: SetupBody,
	person: string,
	status: SetupFilingStatus,
	incomes: readonly TaxIncomeView[],
): boolean {
	return returnAdults(body, person, status).some((adult) => {
		const labels = incomes
			.filter((income) => income.owner === adult || income.owner === "shared")
			.flatMap((income) => (income.kind === null ? [] : [income.kind]))
		return showsSocialSecurity(jobOf(body, adult), labels)
	})
}
