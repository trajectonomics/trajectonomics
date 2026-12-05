/**
 * Step Work's own rows (design): the closed job chips with their labels, each job's pay label, the income drafts
 * a block edits, and the shared pot. Pure: the answers in, the rows out; money stays the decimal string the
 * person typed, and a job never removes a row.
 */
import type { SetupEdit } from "../../edit/setup-edit"
import { typedAmount as decimalAmount } from "../plan-items/form"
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

/**
 * Whitespace gone, then the planner's `typedAmount`. Thousands commas come off ("9,000.50"). Any other
 * comma stays, so a decimal comma is refused instead of being saved a hundred times larger.
 */
function readAmount(text: string): string | null {
	return decimalAmount(text.replace(/\s/g, ""))
}

/** An amount as the form stores it, and as a save sends it. A refused comma is kept, never dropped. */
export function typedAmount(text: string): string {
	return readAmount(text) ?? text.replace(/\s/g, "")
}

/** The decimal string a save sends: the same reading as `typedAmount`. */
export function plainAmount(text: string): string {
	return typedAmount(text)
}

/**
 * What is wrong with a row's amount, before any request: empty, zero, or not a number `typedAmount` reads.
 * A decimal comma ("9000,50", "1,2,3") is this problem.
 */
export function amountProblem(text: string): string | null {
	const plain = readAmount(text)
	return plain === null || /^0(?:\.0*)?$/.test(plain) ? W.amountNeeded : null
}
