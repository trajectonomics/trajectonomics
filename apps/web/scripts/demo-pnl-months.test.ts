import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { snapshot } from "../src/lib/contract"
import { pnlMonthAnswer, pnlMonthFiles, pnlMonthRead } from "../src/lib/snapshot/pnl-month"
import { DEMO_PNL_DIR, DEMO_PNL_MISSING, demoSnapshotJson } from "./demo-snapshot"

/** Every file under the generated folder, as a path from it. */
function filesUnder(root: string): string[] {
	return readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
}

/** The list the `demo` task should have written, from the Snapshot it wrote beside them. */
async function expected(): Promise<{ month: string; file: string }[]> {
	return pnlMonthFiles(snapshot.parse(await demoSnapshotJson()))
}

describe("the Demo P&L files", () => {
	test("one per viewing month from the first history month to the As-of", async () => {
		if (!existsSync(DEMO_PNL_DIR)) throw new Error(DEMO_PNL_MISSING)
		const list = await expected()
		// The Demo's ledger starts in Nov 2024; its As-of is Oct 2026.
		expect(list).toHaveLength(24)
		expect(list[0]?.month).toBe("2024-11")
		expect(list.at(-1)?.month).toBe("2026-10")
		expect(filesUnder(DEMO_PNL_DIR).sort()).toEqual(list.map((item) => item.file).sort())
	})

	test("each is a successful answer of its own month, with no scratch path left in it", async () => {
		if (!existsSync(DEMO_PNL_DIR)) throw new Error(DEMO_PNL_MISSING)
		const demo = snapshot.parse(await demoSnapshotJson())
		for (const { month, file } of await expected()) {
			const text = readFileSync(join(DEMO_PNL_DIR, file), "utf8")
			const answer = pnlMonthAnswer.parse(JSON.parse(text))
			expect(answer.ok, file).toBe(true)
			if (!answer.ok) continue
			expect(answer.pnl.ok, file).toBe(true)
			expect(answer.pnl.argv, file).toEqual(pnlMonthRead(demo.params.asOf, month))
			expect(text.includes(tmpdir()), file).toBe(false)
			expect(text.includes("traj-web-demo-"), file).toBe(false)
		}
	})
})
