import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { ONE_PLAN_MVP } from "../mvp"
import { viewingMonth, viewingRange } from "../viewing-date/range"
import { stepTitle, taxSteps } from "./steps"

const DEMO: Snapshot = snapshotSchema.parse(await demoSnapshotJson())
const MONTH = viewingMonth("", viewingRange(DEMO.params))
const RUN = DEMO.reads.projections["base"]
const ALLOWANCES = DEMO.reads.allowances["base"]
const SHOWN_READ = DEMO.reads.documents["base"]
if (RUN?.ok !== true || ALLOWANCES?.ok !== true || SHOWN_READ?.ok !== true)
	throw new Error("the Demo has the base reads")

const input = {
	plan: "base",
	run: RUN.data,
	allowances: ALLOWANCES.data,
	shown: SHOWN_READ.data.scenario,
	filer: null,
	month: MONTH,
	people: new Map(),
	claimsHolder: null,
} as const

describe("taxSteps: the edges", () => {
	test("no run, tax not applied, or no tax year in the month gives no card", () => {
		expect(taxSteps({ ...input, run: null })).toBeNull()
		expect(taxSteps({ ...input, run: { ...RUN.data, tax: "not_applied" } })).toBeNull()
		expect(taxSteps({ ...input, run: { ...RUN.data, taxYears: [] } })).toBeNull()
	})

	test("no allowances read puts the choice first, then the claims, unless the MVP drops the choice", () => {
		const view = taxSteps({ ...input, allowances: null })
		if (ONE_PLAN_MVP) {
			expect(view?.steps.every((step) => step.kind === "claim")).toBe(true)
		} else {
			expect(view?.steps[0]).toEqual({
				kind: "choose",
				key: "choose",
				state: "todo",
				href: "/optimize/allowances/",
			})
			expect(view?.steps.slice(1).every((step) => step.kind === "claim")).toBe(true)
		}
		expect(view?.saving).toBeNull()
	})

	test("a past year with no allowances year states only the claims", () => {
		const old = structuredClone(RUN.data)
		const first = old.taxYears[0]
		if (first === undefined) throw new Error("the Demo states a tax year")
		old.taxYears = [{ ...first, from: "2020-01-01", to: "2020-12-31" }]
		const view = taxSteps({ ...input, run: old, month: "2020-06" })
		expect(view?.saving).toBeNull()
		expect(view?.steps.every((step) => step.kind === "claim")).toBe(true)
	})

	test("a step's title names the fund and the amount, masked when asked", () => {
		const view = taxSteps(input)
		const fund = view?.steps[0]
		if (fund === undefined) throw new Error("the Demo has a fund step")
		expect(stepTitle(fund)).toBe("Put up to 324,000.00 more into RMF")
		expect(stepTitle(fund, true)).toBe("Put up to ••••• more into RMF")
	})
})
