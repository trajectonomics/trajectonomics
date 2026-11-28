/** A plan document with one Milestone put in its place, appended, or taken out. The document's other entries are kept as they are. */
import { milestoneLabel, type ScenarioDocument, type ScenarioMilestone } from "../../contract"

/** The id an entry states, even one the contract cannot parse, or null for one no read can name. */
export function entryId(entry: unknown): string | null {
	const read = milestoneLabel.safeParse(entry)
	return read.success ? read.data.id : null
}

/** The document with the Milestone in the place its id holds, or last when the document holds none of that id. */
export function withMilestone(
	doc: ScenarioDocument,
	milestone: ScenarioMilestone,
): ScenarioDocument {
	const list = doc.milestones ?? []
	const found = list.some((entry) => entryId(entry) === milestone.id)
	const milestones = found
		? list.map((entry) => (entryId(entry) === milestone.id ? milestone : entry))
		: [...list, milestone]
	return { ...doc, milestones }
}

/** The document without the Milestone of that id; a document that holds none is returned as it is. */
export function withoutMilestone(doc: ScenarioDocument, id: string): ScenarioDocument {
	const list = doc.milestones ?? []
	const milestones = list.filter((entry) => entryId(entry) !== id)
	return milestones.length === list.length ? doc : { ...doc, milestones }
}
