/** The incomes one return draws (design H §2): each Flow's label and amount, and the kind it is filed under. Pure: the
 * answers and the visit's drafts in, the income rows out. */
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupFilingStatus } from "../../edit/setup-tax"
import { incomeLabelDefault } from "./tax-defaults"
import { jobOf } from "./tax-people"
import type { TaxDrafts, TaxIncomeView } from "./tax-types"
import { TAX_FREE } from "./tax-words"
import { rowKindOf } from "./work"

type Income = SetupBody["incomes"][number]

/** The label each income Flow stores, by id. */
function storedLabels(body: SetupBody): ReadonlyMap<string, string> {
	return new Map((body.tax?.labels ?? []).map((entry) => [entry.flow, entry.label]))
}

/** The kind one income is filed under: the page's choice, the stored label, or the job's default. */
function kindOf(
	body: SetupBody,
	income: Income,
	drafts: TaxDrafts | null,
	stored: ReadonlyMap<string, string>,
): string | null {
	const chosen = drafts?.kinds[income.id]
	if (chosen !== undefined) return chosen
	const saved = stored.get(income.id)
	if (saved !== undefined) return saved
	return incomeLabelDefault(jobOf(body, income.owner), rowKindOf(income.label))
}

/** One income as its card draws it; the kind is null when nobody chose one. */
function incomeView(
	body: SetupBody,
	income: Income,
	drafts: TaxDrafts | null,
	stored: ReadonlyMap<string, string>,
): TaxIncomeView {
	const kind = kindOf(body, income, drafts, stored)
	return {
		flow: income.id,
		label: income.label,
		amount: income.amount,
		frequency: income.frequency,
		owner: income.owner,
		kind,
		missing: kind === null,
		taxFree: kind === TAX_FREE,
	}
}

/** The incomes one return owns: all of a joint return, and otherwise its own plus an income of both. */
export function incomesFor(
	body: SetupBody,
	person: string,
	status: SetupFilingStatus,
	drafts: TaxDrafts | null,
): readonly TaxIncomeView[] {
	const stored = storedLabels(body)
	return body.incomes
		.filter(
			(income) =>
				status === "married_joint" || income.owner === person || income.owner === "shared",
		)
		.map((income) => incomeView(body, income, drafts, stored))
}
