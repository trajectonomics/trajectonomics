import type { Fi, HouseholdDocument, Snapshot } from "../../contract"
import { type BestCaseView, fiModelOf, type UnreachableFi } from "../fi/model"
import { householdOf, type PersonNames, personNames } from "../item-names"
import { homePlan } from "./scenario"

/** Home's answer to "when could I stop working?", built only from Snapshot fields. */
export interface HeroView {
	/** The answer: the FI date and the holder's and partner's ages. */
	readonly sentence: string
}

/** The hero of a Snapshot's plan, or null when it has no plan or no FI read to answer from. */
export function heroOf(snapshot: Snapshot, requested = ""): HeroView | null {
	const plan = homePlan(snapshot, requested)
	if (plan === null) return null
	const read = snapshot.reads.fi[plan]
	if (read === undefined || !read.ok) return null
	const household = householdOf(snapshot, plan)
	const people = personNames(household)
	return {
		sentence: sentenceOf(read.data, household, people),
	}
}

/** The answer's sentence: the FI date and the holder's and partner's ages, never the chance note. */
function sentenceOf(fi: Fi, household: HouseholdDocument | null, people: PersonNames): string {
	const model = fiModelOf(fi, people)
	if (model.kind === "unreachable") return unreachableSentence(model)
	const ages = agesClauseOf(fi, household, people)
	return ages === null
		? `You could stop working in ${model.month}.`
		: `You could stop working in ${model.month}, ${ages}.`
}

/** "when you are 50 and your partner is 48": the holder and partner only, by the role words the lookup states. */
function agesClauseOf(
	fi: Fi,
	household: HouseholdDocument | null,
	people: PersonNames,
): string | null {
	if (!fi.fi.reachable) return null
	const roles = new Map((household?.people ?? []).map((person) => [person.id, person.role]))
	const parts: string[] = []
	for (const entry of fi.fi.ages) {
		const role = roles.get(entry.person)
		if (role !== "holder" && role !== "partner") continue
		const subject = people.get(entry.person)?.subject ?? entry.person
		parts.push(`${subject} ${subject === "you" ? "are" : "is"} ${entry.age}`)
	}
	return parts.length === 0 ? null : `when ${andList(parts)}`
}

/** The parts as one list: "a", "a and b", "a, b and c". */
function andList(parts: readonly string[]): string {
	if (parts.length === 1) return parts[0] ?? ""
	return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
}

/** The Health page's count of failed checks in words; the Overview no longer draws a badge with it. */
export function warningsLabel(count: number): string | null {
	return count === 0 ? null : count === 1 ? "1 thing to check" : `${count} things to check`
}

/** The unreachable answer: the horizon, the FI model's binding sentence and the CLI's best case, if any. */
function unreachableSentence(model: UnreachableFi): string {
	const parts = [`No stop month before ${model.horizon} works on this plan.`, model.sentence]
	if (model.best !== null) parts.push(bestCaseSentence(model.best))
	return parts.join(" ")
}

/** What the CLI's best case says: when the money runs out, or when the buffer is breached. */
function bestCaseSentence(best: BestCaseView): string {
	if (best.kind === "runsOut")
		return `If earned income stopped in ${best.month}, the money runs out on ${best.date}.`
	return `If earned income stopped in ${best.month}, accessible net worth falls short of the buffer on ${best.date}.`
}
