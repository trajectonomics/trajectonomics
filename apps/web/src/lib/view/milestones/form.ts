/** What the Milestone form reads from one plan (web ADR 0035): the build context, and its choices by their words. */
import type { Choice } from "../plan-items/options"
import type { MilestoneBuildContext } from "./check"
import { entryId } from "./document"
import type { MilestonePlan } from "./plan"
import { parsedOf } from "./read"

/** The words of an id, by kind: the page's names, as `currentItemText` states them. */
export type FormLabel = (kind: "account" | "person" | "milestone", id: string) => string

/** Every Milestone id the document states, including an entry the contract cannot parse, so a new id avoids it too. */
function allMilestoneIds(plan: MilestonePlan): string[] {
	return (plan.doc.milestones ?? []).flatMap((entry) => {
		const id = entryId(entry)
		return id === null ? [] : [id]
	})
}

/** What a build is made against: the stored entry, the plan's Accounts and people, and the As-of. */
export function milestoneContextOf(plan: MilestonePlan, entry: unknown): MilestoneBuildContext {
	const existing = parsedOf(entry)
	return {
		stored: entry,
		otherIds: allMilestoneIds(plan).filter((id) => id !== (existing?.id ?? "")),
		accountIds: plan.doc.accounts.map((account) => account.id),
		personIds: plan.household?.people.map((person) => person.id) ?? [],
		household: plan.household,
		asOf: plan.asOf,
	}
}

/** The form's choices: the plan's Accounts, its household's people, and its other Milestones, each by its words. */
export function milestoneFormOf(plan: MilestonePlan, entry: unknown, label: FormLabel) {
	const existing = parsedOf(entry)
	const choices = (kind: "account" | "person" | "milestone", values: readonly string[]) =>
		values.map((id): Choice => ({ value: id, label: label(kind, id) }))
	return {
		accounts: choices(
			"account",
			plan.doc.accounts.map((account) => account.id),
		),
		people: choices("person", plan.household?.people.map((person) => person.id) ?? []),
		milestones: choices(
			"milestone",
			allMilestoneIds(plan).filter((id) => id !== (existing?.id ?? "")),
		),
	}
}
