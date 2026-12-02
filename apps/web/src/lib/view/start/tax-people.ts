/** Who step Tax asks about (design H §2): the adults, the earners, the returns a filing holds, and the dependent limits
 * its claims allow. Pure: the answers in, the people and counts out. */
import type { SetupBody } from "../../edit/setup-edit"
import { claimantOf, earnersOf, filingStatus, type SetupFilingStatus } from "../../edit/setup-tax"
import type { Adult, Work } from "./tax-defaults"
import type { TaxDrafts } from "./tax-types"

/** Whether the household holds a partner. */
export function hasPartner(body: SetupBody): boolean {
	return body.people.some((person) => person.role === "partner")
}

/** Whether the answers say the pair is married, which no household without a partner can. */
export function marriedOf(body: SetupBody, drafts: TaxDrafts | null): boolean {
	if (!hasPartner(body)) return false
	return drafts === null ? body.married === true : drafts.married
}

/** The filing draft: the stored choice, or the one the visit chose. */
export function filingOf(body: SetupBody, drafts: TaxDrafts | null): "separate" | "joint" {
	return drafts === null ? (body.tax?.filing ?? "separate") : drafts.filing
}

/** The body as the filing rules read it: the visit's marriage and choice, and nothing else changed. */
export function statusBody(body: SetupBody, drafts: TaxDrafts | null): SetupBody {
	const { married: _stored, ...rest } = body
	const tax =
		body.incomes.length === 0 ? null : { filing: filingOf(body, drafts), labels: [], returns: [] }
	return { ...rest, ...(marriedOf(body, drafts) ? { married: true as const } : {}), tax }
}

/** The filing status the visit's answers derive, or null with no income. */
export function statusOf(body: SetupBody, drafts: TaxDrafts | null): SetupFilingStatus | null {
	return filingStatus(statusBody(body, drafts))
}

/** The people whose own returns a filing holds: each earner separately, the holder together, or the one earner. */
export function returnPeople(body: SetupBody, status: SetupFilingStatus): readonly string[] {
	if (status === "married_separate") return earnersOf(body)
	if (status === "married_joint") return ["me"]
	const one = claimantOf(body, status)
	return one === null ? [] : [one]
}

/** The person one adult record states, whose job and gender the defaults read. */
function adultOf(body: SetupBody, id: string): Adult | undefined {
	return body.people.find(
		(person): person is Adult => person.role !== "dependent" && person.id === id,
	)
}

/** The job an income's owner states; a shared income reads the holder's job. */
export function jobOf(body: SetupBody, owner: string): Work | undefined {
	return adultOf(body, owner === "shared" ? "me" : owner)?.work
}

/** The number of child dependents the claims select offers. */
export function childCount(body: SetupBody): number {
	return body.people.filter((person) => person.role === "dependent" && person.relation === "child")
		.length
}

/** The number of parent dependents the household holds. */
export function parentCount(body: SetupBody): number {
	return body.people.filter((person) => person.role === "dependent" && person.relation === "parent")
		.length
}

/** Whether a parent dependent turns 60 or more in the As-of year, so the Parents select shows. */
export function showsParents(body: SetupBody): boolean {
	const year = Number(body.asOf.slice(0, 4))
	return body.people.some(
		(person) =>
			person.role === "dependent" &&
			person.relation === "parent" &&
			year - Number(person.born.slice(0, 4)) >= 60,
	)
}

/** The most parents a return may claim: 2, or 4 for the two one-return married statuses. */
export function parentsLimit(status: SetupFilingStatus | null): number {
	return status === "married_joint" || status === "married_no_income_spouse" ? 4 : 2
}

/** The return whose card draws the insurance disclosure: the holder's when it has one, else the first return. */
export function extrasPersonOf(returns: readonly { readonly person: string }[]): string | null {
	if (returns.some((one) => one.person === "me")) return "me"
	return returns[0]?.person ?? null
}

/** The child dependents born 2018 or later, the ones the higher-rate child allowance counts. */
export function higherChildCount(body: SetupBody): number {
	return body.people.filter(
		(person) =>
			person.role === "dependent" &&
			person.relation === "child" &&
			Number(person.born.slice(0, 4)) >= 2018,
	).length
}
