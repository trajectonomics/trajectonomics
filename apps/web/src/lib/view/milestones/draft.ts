/** One condition of the Milestone form as it holds its text: no date, age, months, figure, amount, times or terms starts filled in. */
import type { ScenarioMilestone } from "../../contract"
import { figureDraftOf } from "./figures"
import { timesText } from "./times"

/** One condition as text. `kind` is "" until chosen, then "date", "age", "after", "amount" or "multiple". */
export interface CriterionDraft {
	/** The id an existing criterion keeps; "" for a new one, which takes its form kind's word. */
	id: string
	kind: string
	/** "On a date": the date as typed. An age condition writes the Snapshot's As-of instead. */
	date: string
	/** "At an age": the person, and the age in whole years as typed. */
	person: string
	age: string
	/** "Some months after": the other Milestone, after or before it, and whole months. */
	milestone: string
	direction: string
	months: string
	/** "When a figure reaches": the figure and its Accounts, at least or at most, the amount, and the money. */
	figure: string
	accounts: string[]
	comparison: string
	amount: string
	/** "When one figure reaches N times another": the other figure and its Accounts, and the times. */
	base: string
	baseAccounts: string[]
	times: string
	terms: string
}

/** The Milestone form as it holds its text: the id an existing Milestone keeps, the name, the combine word and its conditions. */
export interface MilestoneDraft {
	id: string
	name: string
	combine: string
	criteria: CriterionDraft[]
}

/** One condition with nothing typed and nothing chosen. */
export function emptyCriterion(): CriterionDraft {
	return {
		id: "",
		kind: "",
		date: "",
		person: "",
		age: "",
		milestone: "",
		direction: "",
		months: "",
		figure: "",
		accounts: [],
		comparison: "",
		amount: "",
		base: "",
		baseAccounts: [],
		times: "",
		terms: "",
	}
}

/** A new Milestone's form: no name, no combine word and one unchosen condition. */
export function emptyDraft(): MilestoneDraft {
	return { id: "", name: "", combine: "", criteria: [emptyCriterion()] }
}

/** The condition a stored criterion reads back as, with its kinds resolved by `formKindOf`. */
export function criterionDraftOf(criterion: ScenarioMilestone["criteria"][number]): CriterionDraft {
	const draft = emptyCriterion()
	if (criterion.kind === "date") {
		return { ...draft, id: criterion.id, kind: "date", date: criterion.on }
	}
	if (criterion.kind === "milestone") {
		return {
			...draft,
			id: criterion.id,
			kind: "after",
			milestone: criterion.milestone,
			direction: criterion.months < 0 ? "before" : "after",
			months: String(Math.abs(criterion.months)),
		}
	}
	const figure = figureDraftOf(criterion.metric)
	const shared: CriterionDraft = {
		...draft,
		id: criterion.id,
		kind: criterion.kind,
		figure: figure.figure,
		accounts: [...figure.accounts],
		comparison: criterion.op,
		terms: criterion.terms,
	}
	if (criterion.kind === "metric") {
		return { ...shared, kind: "amount", amount: criterion.amount }
	}
	return {
		...shared,
		kind: "multiple",
		base: figureDraftOf(criterion.base).figure,
		baseAccounts: [...figureDraftOf(criterion.base).accounts],
		times: timesText(criterion.num, criterion.den),
	}
}
