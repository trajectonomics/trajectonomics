import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { snapshot } from "../src/lib/contract"
import { breakdownAnswer, breakdownFiles, sameProjection } from "../src/lib/snapshot/breakdown"
import { DEMO_BREAKDOWN_DIR, DEMO_BREAKDOWN_MISSING, demoSnapshotJson } from "./demo-snapshot"

/** Every file under the generated folder, as a path from it. */
function filesUnder(root: string): string[] {
	return readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
}

/** The list the `demo` task should have written, from the Snapshot it wrote beside them. */
async function expectedFiles(): Promise<string[]> {
	return breakdownFiles(snapshot.parse(await demoSnapshotJson())).map((item) => item.file)
}

/** The months a file states, read from the file. */
function readOf(file: string) {
	const answer = breakdownAnswer.parse(
		JSON.parse(readFileSync(join(DEMO_BREAKDOWN_DIR, file), "utf8")),
	)
	if (!answer.ok || !answer.breakdown.ok) throw new Error(`${file} is not a successful read`)
	return answer.breakdown.data
}

describe("the Demo breakdown files", () => {
	test("one per Reporting year of every Demo plan", async () => {
		if (!existsSync(DEMO_BREAKDOWN_DIR)) throw new Error(DEMO_BREAKDOWN_MISSING)
		const actual = filesUnder(DEMO_BREAKDOWN_DIR)
		const expected = await expectedFiles()
		// Four Demo plans, each spanning 28 Reporting years from 2026 to 2053.
		expect(expected.length).toBe(112)
		expect(actual.sort()).toEqual(expected.sort())
	})

	test("each is a successful answer, with no scratch path left in it", async () => {
		if (!existsSync(DEMO_BREAKDOWN_DIR)) throw new Error(DEMO_BREAKDOWN_MISSING)
		for (const file of await expectedFiles()) {
			const text = readFileSync(join(DEMO_BREAKDOWN_DIR, file), "utf8")
			const answer = breakdownAnswer.parse(JSON.parse(text))
			expect(answer.ok, file).toBe(true)
			if (answer.ok) expect(answer.breakdown.ok, file).toBe(true)
			expect(text.includes(tmpdir()), file).toBe(false)
			expect(text.includes("traj-web-demo-"), file).toBe(false)
		}
	})

	test("each holds its own year's months, at a January start, of the run the Snapshot holds", async () => {
		if (!existsSync(DEMO_BREAKDOWN_DIR)) throw new Error(DEMO_BREAKDOWN_MISSING)
		const demo = snapshot.parse(await demoSnapshotJson())
		for (const { plan, year, file } of breakdownFiles(demo)) {
			const data = readOf(file)
			const held = demo.reads.projections[plan]
			expect(data.yearStart, file).toBe(1)
			const months = data.tables.find((table) => table.name === "cashflowMonthTotals")
			expect(months?.rows.length ?? 0, file).toBeGreaterThan(0)
			expect(
				months?.rows.every((row) => row.year === year),
				file,
			).toBe(true)
			expect(held?.ok === true && sameProjection(held.data, data), file).toBe(true)
		}
	})
})
