import { describe, expect, test } from "bun:test"
import { DOC, HOUSEHOLD, STOP_WORK_ENTRY } from "./plans.test-support"
import { draftOf, editable } from "./read"

describe("a Milestone as the form's text", () => {
	test("the name is the label the document states, and a Milestone with none shows its id", () => {
		const draft = draftOf(DOC.milestones?.[0], HOUSEHOLD)
		expect(draft).toMatchObject({ id: "retire", name: "Retire", combine: "any" })
		const bare = draftOf(
			{ id: "bare", combine: "all", criteria: [{ id: "on", kind: "date", on: "2030-01-01" }] },
			HOUSEHOLD,
		)
		expect(bare.name).toBe("bare")
	})

	test("a date a household age anchor pins reads as At an age, with the person and the age", () => {
		const draft = draftOf(STOP_WORK_ENTRY, HOUSEHOLD)
		expect(draft.criteria[0]).toMatchObject({ id: "age", kind: "age", person: "me", age: "60" })
	})

	test("each other kind reads back with its fields, and times as text", () => {
		const retire = draftOf(DOC.milestones?.[0], HOUSEHOLD)
		expect(retire.criteria[1]).toMatchObject({
			id: "after",
			kind: "after",
			milestone: "stop-work",
			direction: "after",
			months: "6",
		})
		const amount = draftOf(DOC.milestones?.[2], HOUSEHOLD)
		expect(amount.criteria[0]).toMatchObject({
			kind: "amount",
			figure: "netWorth",
			comparison: "atLeast",
			amount: "10000000.00",
			terms: "nominal",
		})
		const multiple = draftOf(DOC.milestones?.[3], HOUSEHOLD)
		expect(multiple.criteria[0]).toMatchObject({
			kind: "multiple",
			figure: "accounts",
			accounts: ["home"],
			base: "netWorth",
			times: "2.5",
			terms: "real",
		})
	})

	test("a new Milestone's text holds nothing: no name, no combine word and one unchosen condition", () => {
		expect(draftOf(null, HOUSEHOLD)).toMatchObject({
			id: "",
			name: "",
			combine: "",
			criteria: [{ kind: "", date: "", person: "", amount: "", times: "" }],
		})
		expect(draftOf("not a milestone", HOUSEHOLD).id).toBe("")
	})
})

describe("whether the form may edit a Milestone", () => {
	test("every Milestone of the fixture is editable", () => {
		for (const entry of DOC.milestones ?? []) expect(editable(entry, DOC, HOUSEHOLD)).toBe(true)
	})

	test("an entry that does not parse, a den the form cannot show and an unknown Account are not editable", () => {
		expect(editable({ id: "x", combine: "some", criteria: [] }, DOC, HOUSEHOLD)).toBe(false)
		const den = structuredClone(DOC.milestones?.[3])
		const criterion = (den as { criteria: { den: number }[] }).criteria[0]
		if (criterion !== undefined) criterion.den = 3
		expect(editable(den, DOC, HOUSEHOLD)).toBe(false)
		const unknown = structuredClone(DOC.milestones?.[3])
		const account = (unknown as { criteria: { metric: { accounts: string[] } }[] }).criteria[0]
		if (account !== undefined) account.metric.accounts = ["nowhere"]
		expect(editable(unknown, DOC, HOUSEHOLD)).toBe(false)
	})

	test("a date pinned to a life end or a joining is not editable, and a plain date still is", () => {
		const lifeEnd = {
			id: "end",
			combine: "all",
			criteria: [{ id: "on", kind: "date", on: "2050-01-01" }],
		}
		const household = {
			...HOUSEHOLD,
			anchors: [{ path: "milestones.end.criteria.on.on", person: "me", at: "lifeEnd" as const }],
		}
		expect(editable(lifeEnd, DOC, household)).toBe(false)
		expect(editable(lifeEnd, DOC, HOUSEHOLD)).toBe(true)
	})
})
