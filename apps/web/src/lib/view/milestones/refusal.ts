/**
 * Which field of the Milestone form a `traj` refusal names (web ADR 0035). A path comes in two forms: the core names a
 * Milestone and a Criterion by index (`document.milestones.0.criteria.1.amount`) and the decimal conversion by id
 * (`document.milestones.retire.criteria.amount.amount`). Each segment is matched against the ids the save sent first, and
 * its index second. A household refusal names an anchor by its index in the household the save sent.
 */
import type { ErrorBody, HouseholdDocument } from "../../contract"
import { localPath, splitPath } from "../document-path"
import type { Problems, Shown } from "../plan-items/problems"
import type { BuiltMilestone } from "./build"
import { criterionPath } from "./read"

/** What the last save sent: the Milestone's id and place, its criterion ids, and the condition each anchor pins. */
export interface MilestoneLayout {
	readonly id: string
	/** The index the Milestone takes in the document's list, which the core names it by. */
	readonly at: number
	readonly criteria: readonly string[]
	/** One entry per age anchor: its index in the household sent, and the condition it pins. */
	readonly anchors: readonly { readonly anchor: number; readonly at: number }[]
}

const NONE: MilestoneLayout = { id: "", at: 0, criteria: [], anchors: [] }

/**
 * The layout of a Milestone as it is saved: its place in the document, and where each of its anchors sits in the
 * household the save sent (`household`, the one `milestoneSaves` built), by the condition its path pins.
 */
export function layoutOf(
	built: BuiltMilestone | null,
	at = 0,
	household: HouseholdDocument | null = null,
): MilestoneLayout {
	if (built === null) return NONE
	const anchors = built.anchors.flatMap((anchor) => {
		const criterion = built.criterionIds.findIndex(
			(id) => criterionPath(built.milestone.id, id) === anchor.path,
		)
		const place = household?.anchors.findIndex((one) => one.path === anchor.path) ?? -1
		return criterion < 0 || place < 0 ? [] : [{ anchor: place, at: criterion }]
	})
	return { id: built.milestone.id, at, criteria: built.criterionIds, anchors }
}

/** The position a path segment names: its id first, then its index. */
function placeOf(ids: readonly string[], segment: string): number {
	const byId = ids.indexOf(segment)
	if (byId >= 0) return byId
	return /^\d+$/.test(segment) && Number(segment) < ids.length ? Number(segment) : -1
}

const FIELDS: Readonly<Record<string, string>> = {
	kind: "kind",
	milestone: "milestone",
	months: "months",
	op: "comparison",
	amount: "amount",
	num: "times",
	den: "times",
	terms: "terms",
}

/** The field of a metric's or a base's Accounts, or of the figure itself. */
function sectionFields(section: string, part: string | undefined): string[] {
	const accounts = part === "accounts"
	if (section === "metric") return [accounts ? "accounts" : "figure"]
	return [accounts ? "baseAccounts" : "base"]
}

/** The fields of a criterion a path names: an age condition's date is its person and age. */
function criterionFields(rest: readonly string[], age: boolean): string[] {
	if (rest[0] === "on") return age ? ["person", "age"] : ["date"]
	const section = rest[0]
	if (section === "metric" || section === "base") return sectionFields(section, rest[1])
	const name = FIELDS[section ?? ""]
	return name === undefined ? [] : [name]
}

/** The fields a refusal under one Milestone names, or [] when it names none the form shows. */
function underMilestone(rest: readonly string[], layout: MilestoneLayout): string[] {
	if (rest.length === 0 || rest[0] === "id" || rest[0] === "displayLabel") return ["name"]
	if (rest[0] === "combine") return ["combine"]
	if (rest[0] !== "criteria") return []
	if (rest.length === 1) return ["criteria"]
	const index = placeOf(layout.criteria, rest[1] ?? "")
	if (index < 0) return []
	const age = layout.anchors.some((anchor) => anchor.at === index)
	const prefix = `criteria.${index}`
	return criterionFields(rest.slice(2), age).map((field) => `${prefix}.${field}`)
}

/** The fields a household refusal names: the person and age of the condition its anchor pins. */
function underAnchor(rest: readonly string[], layout: MilestoneLayout): string[] {
	const found = layout.anchors.find((anchor) => anchor.anchor === Number(rest[1] ?? ""))
	const index = found?.at ?? -1
	return index < 0 ? [] : [`criteria.${index}.person`, `criteria.${index}.age`]
}

/** The form fields a refusal names, as the form keys them, or [] when it names none. */
export function milestoneFieldsOfRefusal(
	error: ErrorBody | null,
	layout: MilestoneLayout,
): string[] {
	if (error?.path === undefined) return []
	const local = localPath(splitPath(error.path))
	if (local[0] === "anchors") return underAnchor(local, layout)
	if (local[0] !== "milestones") return []
	const segment = local[1] ?? ""
	if (segment !== layout.id && segment !== String(layout.at)) return []
	return underMilestone(local.slice(2), layout)
}

/** What the form shows: its own problems, and the CLI's refusal in its own words at the fields its path names. */
export function milestoneShown(
	problems: Problems,
	refusal: ErrorBody | null,
	message: string | null,
	layout: MilestoneLayout = NONE,
): Shown {
	const refused = milestoneFieldsOfRefusal(refusal, layout)
	const text = message ?? undefined
	return {
		at: (field) => problems[field] ?? (refused.includes(field) ? text : undefined),
		general: problems["general"] ?? (refused.length === 0 ? text : undefined),
	}
}
