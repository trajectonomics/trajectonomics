import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { copyDemoBreakdown } from "./hosted-breakdown"
import { makeScratch, removeScratch } from "./scratch"

/** A small stand-in for the Demo's file list: two plans, one year each. */
const EXPECTED = [
	{ plan: "base", year: 2030, file: "base/1/2030.json" },
	{ plan: "joint", year: 2031, file: "joint/1/2031.json" },
]
const COMMAND = "bunx turbo run demo --filter=@trajectonomics/web"

let from: string
let to: string

beforeEach(async () => {
	from = await makeScratch("traj-web-hosted-breakdown-")
	to = join(from, "out")
})

afterEach(async () => {
	await removeScratch(from)
})

/** Writes one small answer for each named file, as the `demo` task would. */
async function seed(...files: string[]): Promise<void> {
	for (const file of files) {
		const path = join(from, file)
		await mkdir(dirname(path), { recursive: true })
		await writeFile(path, `{"ok":true,"breakdown":${JSON.stringify(file)}}`)
	}
}

describe("the hosted Demo's breakdown files", () => {
	test("fails when the generated folder is missing, and says how to make it", async () => {
		await expect(copyDemoBreakdown(join(from, "absent"), to, EXPECTED)).rejects.toThrow(COMMAND)
	})

	test("fails when one year's file is missing, and names it", async () => {
		await seed(EXPECTED[0]!.file)
		await expect(copyDemoBreakdown(from, to, EXPECTED)).rejects.toThrow(EXPECTED[1]!.file)
		await expect(copyDemoBreakdown(from, to, EXPECTED)).rejects.toThrow(COMMAND)
	})

	test("copies every file, byte for byte", async () => {
		await seed(...EXPECTED.map((item) => item.file))
		expect(await copyDemoBreakdown(from, to, EXPECTED)).toBe(2)
		for (const { file } of EXPECTED) {
			expect(await readFile(join(to, file), "utf8")).toBe(await readFile(join(from, file), "utf8"))
		}
	})
})
