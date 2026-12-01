// The setup steps read their answers through `startAnswersOf`, so a refused save's kept body reaches every one of
// them; only the module that owns the base may read the stored answers directly (web ADR 0053).
import { describe, expect, test } from "bun:test"
import { join } from "node:path"

const ROOT = join(import.meta.dir, "..")

/** The files allowed to call `setupAnswersOf` directly, and why. Empty: every step reads through setup-retry. */
const ALLOWED: Readonly<Record<string, string>> = {}

/** Every step's module that must read through the retry base. */
const FILES = [
	...new Bun.Glob("src/client/start-*.ts").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/components/start/*.svelte").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/components/pages/Start*.svelte").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/lib/view/start/work*.ts").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/lib/view/start/spend*.ts").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/lib/view/start/have*.ts").scanSync({ cwd: ROOT }),
	...new Bun.Glob("src/lib/view/start/tax*.ts").scanSync({ cwd: ROOT }),
]
	.filter((file) => !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts"))
	.sort()

describe("the setup steps' read-back", () => {
	// Mutation: import setupAnswersOf in a Work or Spending module, and this fails.
	test("no step reads setupAnswersOf directly, apart from an allow-listed file", async () => {
		const problems: string[] = []
		for (const file of FILES) {
			const source = await Bun.file(join(ROOT, file)).text()
			if (!source.includes("setupAnswersOf(")) continue
			if (file in ALLOWED) continue
			problems.push(
				`${file}: call startAnswersOf(snapshot) instead, so a refused save's answers reach the step`,
			)
		}
		expect(problems).toEqual([])
	})

	test("scans the Work and Spending modules, the start client, the start components and pages", () => {
		for (const file of [
			"src/client/start-work.svelte.ts",
			"src/client/start-spend-answers.ts",
			"src/components/start/WorkScreen.svelte",
			"src/components/pages/StartYouPage.svelte",
			"src/lib/view/start/work.ts",
			"src/lib/view/start/spend-read.ts",
			"src/lib/view/start/have-read.ts",
			"src/client/start-have.svelte.ts",
			"src/lib/view/start/tax.ts",
			"src/client/start-tax-answers.ts",
		]) {
			expect(FILES).toContain(file)
		}
	})
})
