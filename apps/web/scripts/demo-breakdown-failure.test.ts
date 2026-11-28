import { describe, expect, test } from "bun:test"
import { type Snapshot, snapshot } from "../src/lib/contract"
import { checkParams } from "../src/lib/snapshot/params"
import { demoBreakdownFailure } from "./demo-breakdown"
import { DEMO_INPUT } from "./demo-run"
import { demoSnapshotJson } from "./demo-snapshot"

/** The Demo snapshot with only its `base` projection, so one failed year is the first one read. */
async function baseOnly(): Promise<Snapshot> {
	const demo = snapshot.parse(await demoSnapshotJson())
	const base = demo.reads.projections["base"]
	if (base === undefined) throw new Error("the Demo projects base")
	return { ...demo, reads: { ...demo.reads, projections: { base } } }
}

describe("a Demo breakdown that cannot be read", () => {
	test("fails the demo task with the plan and year named", async () => {
		const params = checkParams({ ...DEMO_INPUT, scenarios: ["base"] })
		if (!params.ok) throw new Error(params.error.message)
		const place = { binary: "/nonexistent/traj", env: {}, records: [], home: "/nonexistent" }
		const message = await demoBreakdownFailure(
			place,
			await baseOnly(),
			params.params,
			"/nonexistent",
		)
		expect(message).toContain("plan base, Reporting year 2026 (base/1/2026.json)")
	})
})
