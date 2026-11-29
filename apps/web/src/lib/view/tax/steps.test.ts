import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { viewingMonth, viewingRange } from "../viewing-date/range"
import { taxStepsOf } from "./steps"

const DEMO: Snapshot = snapshotSchema.parse(await demoSnapshotJson())
const MONTH = viewingMonth("", viewingRange(DEMO.params))
const SHOWN =
	DEMO.reads.documents["base"]?.ok === true ? DEMO.reads.documents["base"].data.scenario : null
if (SHOWN === null) throw new Error("the Demo has the base document")

describe("taxStepsOf: the Demo plans", () => {
	test("base lists its two funds then its five claim groups, with the CLI's saving", () => {
		const view = taxStepsOf(DEMO, "base", null, MONTH)
		expect(view?.saving).toBe("91700.00")
		expect(view?.currency).toBe("THB")
		expect(view?.planKey).toBe(SHOWN.id)
		expect(view?.steps.map((step) => step.key)).toEqual([
			"fund:allowance.retirement.rmf",
			"fund:allowance.thai_esg",
			"claim:family",
			"claim:insurance",
			"claim:home",
			"claim:giving",
			"claim:social",
		])
		expect(view?.steps.every((step) => step.state === "todo")).toBe(true)
	})

	test("joint names the person on each fund and still lists the claims", () => {
		const view = taxStepsOf(DEMO, "joint", null, MONTH)
		expect(
			view?.steps.slice(0, 4).map((step) => (step.kind === "fund" ? step.person : null)),
		).toEqual(["You", "You", "Your partner", "Your partner"])
		expect(view?.steps.filter((step) => step.kind === "claim")).toHaveLength(5)
	})

	test("a separate filing shows each Return its own rows, and no claims on the partner's", () => {
		const mine = taxStepsOf(DEMO, "separate", "me", MONTH)
		expect(mine?.steps.slice(0, 2).map((step) => step.key)).toEqual([
			"fund:allowance.retirement.rmf@me",
			"fund:allowance.thai_esg@me",
		])
		expect(mine?.steps.filter((step) => step.kind === "claim")).toHaveLength(5)
		const partner = taxStepsOf(DEMO, "separate", "partner", MONTH)
		expect(partner?.steps.map((step) => step.key)).toEqual([
			"fund:allowance.retirement.rmf@partner",
		])
		expect(partner?.steps.every((step) => step.kind === "fund")).toBe(true)
	})
})
