/**
 * The tax a step Work save sends (design): the labels of the stored ones whose Flow is still an income, a default
 * label for each new income, and Returns refitted to the filing the new incomes derive. Null when the save cannot
 * state a valid tax, so the page warns before Next and the Tax step asks again. Pure.
 */
import { type SetupBody, type SetupTax, setupEditSchema } from "../../edit/setup-edit"
import { incomeLabelDefault } from "./tax-defaults"
import { type IncomeDraft, rowKindOf, type Work } from "./work"
import { fittedReturns } from "./you-tax"

/** The job an income's owner states; a shared income reads the holder's job. */
function jobOf(body: SetupBody, owner: string): Work | undefined {
	const adults = body.people.filter((person) => person.role !== "dependent")
	const id = owner === "shared" ? adults.find((person) => person.role === "holder")?.id : owner
	const person = body.people.find((one) => one.id === id)
	return person?.role === "dependent" ? undefined : person?.work
}

/** The tax after a Work save: stored labels kept, new ones defaulted, Returns refitted; null when it cannot hold. The
 * draft's own kind labels a row made in this tab, and only a row read back from the ledger reads its label. */
export function taxAfterWork(
	stored: SetupBody,
	next: SetupBody,
	incomes: readonly IncomeDraft[] = next.incomes,
): SetupTax | null {
	const tax = stored.tax
	if (tax === null || next.incomes.length === 0) return null
	const ids = new Set(next.incomes.map((income) => income.id))
	const labels = tax.labels.filter((label) => ids.has(label.flow))
	const labelled = new Set(labels.map((label) => label.flow))
	for (const income of next.incomes) {
		if (labelled.has(income.id)) continue
		const kind = incomes.find((one) => one.id === income.id)?.kind ?? rowKindOf(income.label)
		const label = incomeLabelDefault(jobOf(next, income.owner), kind)
		if (label === null) return null
		labels.push({ flow: income.id, label: label as SetupTax["labels"][number]["label"] })
	}
	const refit: SetupTax = { ...tax, labels, returns: fittedReturns({ ...tax, labels }, next) }
	const candidate: SetupBody = { ...next, tax: refit }
	const checked = setupEditSchema.safeParse(candidate)
	if (!checked.success && checked.error.issues.some((issue) => issue.path[0] === "tax")) {
		return null
	}
	return refit
}

/** Whether these answers drop the stored tax, or return a different set of Returns or a claim on one. */
export function taxFallsAway(
	stored: SetupBody,
	next: SetupBody,
	incomes: readonly IncomeDraft[] = next.incomes,
): boolean {
	if (stored.tax === null) return false
	const tax = taxAfterWork(stored, next, incomes)
	if (tax === null) return true
	return JSON.stringify(tax.returns) !== JSON.stringify(stored.tax.returns)
}
