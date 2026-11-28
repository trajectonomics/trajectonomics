// The fixtures and mocked server of the Milestone save tests (web ADR 0035): the Demo's base plan, the hashes a plan or
// household write returns, and the answers the page's fetch gives in order.

import type {
	HouseholdAnchor,
	HouseholdDocument,
	ScenarioMilestone,
	Snapshot,
} from "../lib/contract"
import { brandHouseholdHash } from "../lib/contract/household-hash.test-support"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { editSession } from "./edit.svelte.js"

export const PLAN = "base"
export const AGE: ScenarioMilestone = {
	id: "age",
	displayLabel: "Age",
	combine: "all",
	criteria: [{ id: "age", kind: "date", on: "2026-10-31" }],
}
export const ANCHOR: HouseholdAnchor = {
	path: "milestones.age.criteria.age.on",
	person: "me",
	age: 60,
}
export const CONTENT = "content"
export const HOUSEHOLD = brandHouseholdHash("household")
export const AFTER = brandHouseholdHash("after-plan")
export const RESTORED = brandHouseholdHash("restored-household")

/** The base plan as the Demo reads it. */
export function plan() {
	const read = DEMO.reads.documents[PLAN]
	if (read?.ok !== true) throw new Error("the Demo reads its base plan")
	return read.data.scenario
}

/** The Demo's Snapshot with the base plan read stating the given hashes, document and household. */
export function snapshotWith(
	contentHash: string,
	householdHash: typeof HOUSEHOLD,
	household: HouseholdDocument | null = plan().household,
): Snapshot {
	const scenario = { ...plan(), contentHash, householdHash, household }
	const read = { ok: true as const, argv: ["scenario", "show"], data: { scenario } }
	return {
		...DEMO,
		reads: { ...DEMO.reads, documents: { ...DEMO.reads.documents, [PLAN]: read } },
	}
}

/** The plan's household with one more anchor, as a Snapshot after the plan write may state it. */
export function householdWith(anchor: HouseholdAnchor): HouseholdDocument {
	const household = plan().household
	if (household === null) throw new Error("the Demo plan has a household")
	return { ...household, anchors: [...household.anchors, anchor] }
}

export const sent: unknown[] = []
const answers: unknown[] = []

/** Queues the answers the mocked server gives, in order, and records each Edit body. */
export function server(...next: unknown[]): void {
	answers.push(...next)
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		sent.push(JSON.parse(String(init.body)))
		return Response.json(answers.shift())
	}) as unknown as typeof fetch
}

export function refused(message: string, code = "invalid_input") {
	return { ok: false, error: { code, exitCode: 2, message } }
}

const realFetch = globalThis.fetch

/** Starts a test with a token and no queued answers or recorded writes. */
export function start(): void {
	sent.length = 0
	answers.length = 0
	editSession.token = "token"
	editSession.clear()
}

/** Leaves the test with the real fetch back, and no session. */
export function stop(): void {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
}
