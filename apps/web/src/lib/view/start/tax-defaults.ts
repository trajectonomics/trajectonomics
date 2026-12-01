/**
 * The tax step's own defaults (design H §2): the label a job suggests for a pay row or a bonus, the children each
 * return claims, and the social security field a section 40(1) earner sees. They are form filling from the answers
 * already given, never a figure `traj` computed. Pure: the setup's answers in, the defaults out.
 */
import type { SetupEdit } from "../../edit/setup-edit"
import { earnersOf, filingStatus, type SetupFilingStatus } from "../../edit/setup-tax"
import { bareLabelOf } from "../../edit/tax-labels"

/** One adult's person record, whose `gender` and `work` a dependent does not carry. */
export type Adult = Extract<SetupEdit["people"][number], { role: "holder" } | { role: "partner" }>

/** The job an adult states, or undefined when they said none. */
export type Work = NonNullable<Adult["work"]>

/** Which added row an income is: the job's own pay row, a bonus, or any other row the person names. */
export type IncomeRowKind = "pay" | "bonus" | "other"

/** The claim counts one adult's return starts with. */
export interface ClaimDefaults {
	readonly children: number
	readonly childrenAtHigherRate: number
	readonly parents: number
}

/** The label a section of the Revenue Code is written under. */
const SECTION_40_1 = "income.section40_1"
const SECTION_40_2 = "income.section40_2"
const SECTION_40_8 = "income.section40_8.general"

/** The jobs paid as an employee, which the statute taxes under section 40(1). */
const EMPLOYEE: ReadonlySet<string> = new Set(["office", "government", "teacher", "health", "tech"])

/** The social security the chip fills: the figure `traj`'s own ceiling allows, never one the page works out. */
export const SOCIAL_SECURITY_CHIP = "10500"

/** The tax label a job suggests for one income row, or null when the person picks it. */
export function incomeLabelDefault(job: Work | undefined, kind: IncomeRowKind): string | null {
	if (job === undefined || kind === "other") return null
	if (job === "freelance") return kind === "pay" ? SECTION_40_2 : null
	if (job === "business") return kind === "pay" ? SECTION_40_8 : null
	return EMPLOYEE.has(job) ? SECTION_40_1 : null
}

/** The adults of the answers, in their own order. */
function adults(body: SetupEdit): Adult[] {
	return body.people.filter((person): person is Adult => person.role !== "dependent")
}

/** The child dependents the As-of counts as eligible, and how many of them were born 2018 or later. */
function eligibleChildren(body: SetupEdit): { all: number; higher: number } {
	const firstYear = Number(body.asOf.slice(0, 4)) - 19
	let all = 0
	let higher = 0
	for (const person of body.people) {
		if (person.role !== "dependent" || person.relation !== "child") continue
		const born = Number(person.born.slice(0, 4))
		if (born < firstYear) continue
		all += 1
		if (born >= 2018) higher += 1
	}
	return { all, higher }
}

/** The adults who claim the children: one return's earner, each of a married pair's returns, or the mother alone. */
function claimants(body: SetupEdit, status: SetupFilingStatus): string[] {
	if (status === "married_joint") {
		return adults(body)
			.filter((person) => person.role === "holder")
			.map((person) => person.id)
	}
	if (status === "married_separate" && body.married !== true) {
		const women = adults(body).filter((person) => person.gender === "woman")
		return women.length === 1 ? women.map((person) => person.id) : []
	}
	return earnersOf(body)
}

/**
 * The children each adult's return claims by default (design H §2): a single parent or the one return claims them all,
 * a married pair filing separately each claims them, and an unmarried pair's go to the one woman, else to nobody. No
 * parent is ever pre-claimed, because income and siblings are unknown.
 */
export function claimDefaults(body: SetupEdit): Record<string, ClaimDefaults> {
	const defaults: Record<string, ClaimDefaults> = {}
	for (const person of adults(body)) {
		defaults[person.id] = { children: 0, childrenAtHigherRate: 0, parents: 0 }
	}
	const status = filingStatus(body)
	if (status === null) return defaults
	const count = eligibleChildren(body)
	const higher = Math.min(count.all, count.higher)
	for (const id of claimants(body, status)) {
		if (defaults[id] === undefined) continue
		defaults[id] = { children: count.all, childrenAtHigherRate: higher, parents: 0 }
	}
	return defaults
}

/** Whether the social security field shows for an earner: a section 40(1) row, and a job that is not government. */
export function showsSocialSecurity(job: Work | undefined, labels: readonly string[]): boolean {
	if (job === "government") return false
	return labels.some((label) => bareLabelOf(label) === SECTION_40_1)
}
