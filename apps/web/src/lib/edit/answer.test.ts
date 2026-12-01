import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../scripts/demo-snapshot"
import { accountValues, errorBody, importResult, snapshot } from "../contract"
import { editAnswer, previewAnswer } from "./answer"

const DEMO = snapshot.parse(await demoSnapshotJson())
const ERROR = errorBody.parse({ code: "not_found", exitCode: 3, message: "No plan." })
const RESULT = accountValues.parse({
	dryRun: false,
	file: "-",
	against: { id: "gains", name: "Gains" },
	values: [],
	counts: { added: 0, unchanged: 0 },
})
const IMPORTED = importResult.parse({
	dryRun: false,
	file: "-",
	rows: [],
	counts: { added: 0, duplicate: 0, rejected: 0 },
})
const STATED = {
	result: RESULT,
	droppedAnchors: ["flows.fund.end"],
	droppedOwners: ["flows.rent"],
	replaced: true,
}

describe("the Edit answer", () => {
	test("an ok answer carries the plan a write replaced, and only as true", () => {
		expect(editAnswer.safeParse({ ok: true, snapshot: DEMO, replaced: true }).success).toBe(true)
		expect(editAnswer.safeParse({ ok: true, snapshot: DEMO, replaced: false }).success).toBe(false)
	})

	test("a failed answer carries what the landed write stated", () => {
		const parsed = editAnswer.safeParse({ ok: false, error: ERROR, ...STATED })
		expect(parsed.success).toBe(true)
		expect(parsed.success && parsed.data.replaced).toBe(true)
	})

	test("a refused save-setup carries the Snapshot it re-read", () => {
		const parsed = editAnswer.safeParse({ ok: false, error: ERROR, snapshot: DEMO })
		expect(parsed.success && parsed.data.snapshot?.params.asOf).toBe(DEMO.params.asOf)
	})

	test("a refused save-setup carries whether its re-read is resumable, and no other answer does", () => {
		const parsed = editAnswer.safeParse({ ok: false, error: ERROR, resumable: true })
		expect(parsed.success && !parsed.data.ok && parsed.data.resumable).toBe(true)
		expect(editAnswer.safeParse({ ok: true, snapshot: DEMO, resumable: true }).success).toBe(false)
	})

	test("a preview's refusal carries no result: nothing was written", () => {
		const refused = previewAnswer.safeParse({ ok: false, error: ERROR, ...STATED })
		expect(refused.success).toBe(false)
	})

	test("an answer carries a recorded import beside the Snapshot", () => {
		const parsed = editAnswer.safeParse({ ok: true, snapshot: DEMO, imported: IMPORTED })
		expect(parsed.success).toBe(true)
		expect(parsed.success && parsed.data.imported).toEqual(IMPORTED)
	})

	test("a record-actuals preview states imported, not result", () => {
		const preview = previewAnswer.safeParse({ ok: true, preview: true, imported: IMPORTED })
		expect(preview.success).toBe(true)
		expect(
			previewAnswer.safeParse({ ok: true, preview: true, result: RESULT, imported: IMPORTED })
				.success,
		).toBe(false)
	})
})
