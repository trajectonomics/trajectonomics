/** Every item that names a Milestone (web ADR 0033), so a delete can refuse before anything is sent, and word it plainly. */
import type { ScenarioDocument } from "../../contract"
import { type ItemNames, itemText } from "../item-names"

/** How an item names a Milestone: a Flow or a payout's edge, or another Milestone's months from it. */
export interface MilestoneReference {
	readonly kind: "flow" | "payout" | "milestone"
	readonly id: string
	/** "start" or "end" for a Flow or a payout; absent for another Milestone. */
	readonly edge?: "start" | "end"
	/** Whole months from it, when another Milestone names it. */
	readonly months?: number
}

/** Whether a raw entry is an object. */
function recordOf(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null
}

/** The id a raw Milestone entry states, or null. */
function idOf(entry: unknown): string | null {
	const id = recordOf(entry)?.["id"]
	return typeof id === "string" ? id : null
}

/** One raw Milestone's criteria that name the Milestone of that id. */
function criteriaOf(entry: unknown, id: string): MilestoneReference[] {
	const other = idOf(entry)
	const criteria = recordOf(entry)?.["criteria"]
	if (other === null || other === id || !Array.isArray(criteria)) return []
	return criteria.flatMap((criterion) => {
		const record = recordOf(criterion)
		if (record?.["kind"] !== "milestone" || record["milestone"] !== id) return []
		const months = record["months"]
		return [
			{ kind: "milestone" as const, id: other, months: typeof months === "number" ? months : 0 },
		]
	})
}

/** The Milestones that fire a number of months from the named one, in document order. */
function milestoneReferencesOf(doc: ScenarioDocument, id: string): MilestoneReference[] {
	return (doc.milestones ?? []).flatMap((entry) => criteriaOf(entry, id))
}

/** Every Flow, payout and other Milestone that names the Milestone of that id, in the document's order. */
export function milestoneReferences(doc: ScenarioDocument, id: string): MilestoneReference[] {
	const flows = doc.flows.flatMap((flow) => {
		const found: MilestoneReference[] = []
		if (flow.startAt === id) found.push({ kind: "flow", id: flow.id, edge: "start" })
		if (flow.endAt === id) found.push({ kind: "flow", id: flow.id, edge: "end" })
		return found
	})
	const payouts = doc.accounts.flatMap((account) => {
		const payout = account.payout
		if (payout === undefined) return []
		const found: MilestoneReference[] = []
		if (payout.startAt === id) found.push({ kind: "payout", id: account.id, edge: "start" })
		if (payout.endAt === id) found.push({ kind: "payout", id: account.id, edge: "end" })
		return found
	})
	return [...flows, ...payouts, ...milestoneReferencesOf(doc, id)]
}

/** The item kind a reference names, for the lookup's words. */
function kindOf(reference: MilestoneReference): "flow" | "account" | "milestone" {
	if (reference.kind === "milestone") return "milestone"
	return reference.kind === "payout" ? "account" : "flow"
}

/** Another Milestone's words: "Retire fires 6 months after it", or "when it does" for none. */
function monthsWords(name: string, months: number): string {
	if (months === 0) return `${name} fires when it does`
	const when = months < 0 ? "before" : "after"
	const count = Math.abs(months)
	return `${name} fires ${count} ${count === 1 ? "month" : "months"} ${when} it`
}

/** One reference in the page's words: "Salary stops at it", "Home starts paying at it", "Retire fires 6 months after it". */
export function referenceWords(reference: MilestoneReference, names: ItemNames): string {
	const name = itemText(names, kindOf(reference), reference.id)
	if (reference.kind === "milestone") return monthsWords(name, reference.months ?? 0)
	if (reference.kind === "payout") {
		return reference.edge === "start" ? `${name} starts paying at it` : `${name} stops paying at it`
	}
	return reference.edge === "start" ? `${name} starts at it` : `${name} stops at it`
}
