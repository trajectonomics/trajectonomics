/**
 * Step Work's own rows (design): the closed job chips with their labels, each job's pay label, the income drafts
 * a block edits, and the shared pot. Pure: the answers in, the rows out; money stays the decimal string the
 * person typed, and a job never removes a row.
 */
import type { Snapshot } from "../../contract"
import type { SetupEdit } from "../../edit/setup-edit"
import { setupAnswersOf } from "./answers"
import type { Adult, IncomeRowKind } from "./tax-defaults"
import { START_WORDS as W } from "./words"

/** The job an adult states. */
export type Work = NonNullable<Adult["work"]>

/** One chip of the closed work list, and the words it shows. */
export interface WorkChoice {
	readonly value: Work
	readonly label: string
}

/** Every job the CLI's work list states, in its order, with the design's labels. */
export const WORK_CHOICES: readonly WorkChoice[] = [
	{ value: "office", label: W.officeWorker },
	{ value: "government", label: W.governmentOfficer },
	{ value: "teacher", label: W.teacher },
	{ value: "health", label: W.doctorOrNurse },
	{ value: "tech", label: W.engineerOrIt },
	{ value: "business", label: W.businessOwner },
	{ value: "freelance", label: W.freelancer },
	{ value: "student", label: W.studentFirstJob },
	{ value: "homemaker", label: W.homemaker },
	{ value: "retired", label: W.retired },
	{ value: "other", label: W.otherWork },
]

/** One income row as the form holds it: the stored shape, with the amount still as the person typed it, and the kind
 * a row created in this tab keeps even after its label changes. A row read back from the ledger has no kind. */
export type IncomeDraft = SetupEdit["incomes"][number] & {
	readonly kind?: IncomeRowKind
}

/** One amount toward the pot, as the form holds it. */
export type PotDraft = NonNullable<SetupEdit["pot"]>[number]

/** The rows and pot a stored save reads back. */
export interface WorkAnswers {
	readonly incomes: readonly IncomeDraft[]
	readonly pot: readonly PotDraft[]
}

/** The income rows and pot the setup plan stores. */
export function workAnswersOf(snapshot: Snapshot): WorkAnswers {
	const body = setupAnswersOf(snapshot)
	return { incomes: body.incomes, pot: body.pot ?? [] }
}

/** The jobs that get no pay row. */
const NO_WORK: ReadonlySet<string> = new Set(["student", "homemaker", "retired"])

/** The label a job's pay row takes: an employee's Salary, a business's Earnings, or none. */
export function payLabelOf(job: Work | undefined): "Salary" | "Earnings" | null {
	if (job === undefined || NO_WORK.has(job)) return null
	return job === "business" || job === "freelance" ? "Earnings" : "Salary"
}

/** Which added row an income is, by the label the chips gave it. */
export function rowKindOf(label: string): IncomeRowKind {
	if (label === "Salary" || label === "Earnings") return "pay"
	return label === "Bonus" ? "bonus" : "other"
}

/** An amount as the form stores it: every comma and every whitespace character gone. */
export function typedAmount(text: string): string {
	return text.replace(/[,\s]/g, "")
}

/** An amount with its thousands commas gone, as the decimal string the CLI reads. */
export function plainAmount(text: string): string {
	return typedAmount(text)
}

/** What is wrong with a row's amount: empty or zero, the one refusal the page makes before any request. */
export function amountProblem(text: string): string | null {
	const plain = plainAmount(text)
	return plain === "" || /^0(?:\.0*)?$/.test(plain) ? W.amountNeeded : null
}
