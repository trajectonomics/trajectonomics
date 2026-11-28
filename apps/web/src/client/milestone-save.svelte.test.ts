import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test"
import type { HouseholdAnchor, ScenarioMilestone, Snapshot } from "../lib/contract"
import { brandHouseholdHash } from "../lib/contract/household-hash.test-support"
import { LOADING } from "../lib/view/state"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { snapshotLoader } from "./browser"
import { editSession } from "./edit.svelte.js"
import { saveMilestone } from "./milestone-save.js"

const PLAN = "base"
const AGE: ScenarioMilestone = {
	id: "age",
	displayLabel: "Age",
	combine: "all",
	criteria: [{ id: "age", kind: "date", on: "2026-10-31" }],
}
const ANCHOR: HouseholdAnchor = { path: "milestones.age.criteria.age.on", person: "me", age: 60 }
const CONTENT = "content"
const HOUSEHOLD = brandHouseholdHash("household")
const AFTER = brandHouseholdHash("after-plan")

const plan = () => {
	const read = DEMO.reads.documents[PLAN]
	if (read?.ok !== true) throw new Error("the Demo reads its base plan")
	return read.data.scenario
}

/** The Demo's Snapshot with the base plan read stating the given hashes and document. */
function snapshotWith(contentHash: string, householdHash: typeof HOUSEHOLD): Snapshot {
	const scenario = { ...plan(), contentHash, householdHash }
	const read = { ok: true as const, argv: ["scenario", "show"], data: { scenario } }
	return {
		...DEMO,
		reads: { ...DEMO.reads, documents: { ...DEMO.reads.documents, [PLAN]: read } },
	}
}

const realFetch = globalThis.fetch
const sent: unknown[] = []
const answers: unknown[] = []

/** Queues the answers the mocked server gives, in order, and records each Edit body. */
function server(...next: unknown[]): void {
	answers.push(...next)
	globalThis.fetch = (async (_url: string, init: RequestInit) => {
		sent.push(JSON.parse(String(init.body)))
		return Response.json(answers.shift())
	}) as unknown as typeof fetch
}

function refused(message: string) {
	return { ok: false, error: { code: "invalid_input", exitCode: 2, message } }
}

beforeEach(() => {
	sent.length = 0
	answers.length = 0
	editSession.token = "token"
	editSession.clear()
})

afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
})
afterAll(() => snapshotLoader.replace(LOADING))

describe("a Milestone save", () => {
	test("a date sends one plan write and changes nothing else", async () => {
		server({ ok: true, snapshot: snapshotWith("after", AFTER) })
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: { ...AGE, id: "date", criteria: [{ id: "date", kind: "date", on: "2030-01-01" }] },
			anchors: [],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ kind: "apply-plan", name: PLAN, contentHash: CONTENT })
	})

	test("an age sends the plan, then the household, naming the hash the plan write returned", async () => {
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, { ok: true, snapshot: DEMO })
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: AGE,
			anchors: [ANCHOR],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(2)
		expect(sent[1]).toMatchObject({
			kind: "set-household",
			name: PLAN,
			householdHash: AFTER,
		})
		expect(sent[1]).toMatchObject({ household: { anchors: expect.arrayContaining([ANCHOR]) } })
	})

	test("a refused household write puts the plan back as it was read and keeps the refusal", async () => {
		const error = refused("the Scenario holds no item at document.anchors.0")
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, error, {
			ok: true,
			snapshot: DEMO,
		})
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: AGE,
			anchors: [ANCHOR],
		})
		expect(result).toMatchObject({
			done: false,
			failure: error.error,
			message: error.error.message,
		})
		expect(sent).toHaveLength(3)
		expect(sent[2]).toMatchObject({
			kind: "apply-plan",
			contentHash: "after",
			document: plan().document,
		})
	})

	test("a plan that could not be put back says the Milestone kept the As-of as its date", async () => {
		server({ ok: true, snapshot: snapshotWith("after", AFTER) }, refused("no"), refused("no again"))
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: plan().document,
			household: plan().household,
			milestone: AGE,
			anchors: [ANCHOR],
		})
		expect(result.general).toContain("2026-10-31")
		expect(result.general).toContain("its age was not set")
		expect(result.failure).toBeNull()
	})

	test("a changed anchor alone sends the household write, naming the hash the page read", async () => {
		const document = { ...plan().document, milestones: [AGE] }
		server({ ok: true, snapshot: DEMO })
		const result = await saveMilestone({
			name: PLAN,
			contentHash: CONTENT,
			householdHash: HOUSEHOLD,
			asOf: "2026-10-31",
			doc: document,
			household: plan().household,
			milestone: AGE,
			anchors: [{ ...ANCHOR, age: 61 }],
		})
		expect(result.done).toBe(true)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ kind: "set-household", householdHash: HOUSEHOLD })
	})
})
