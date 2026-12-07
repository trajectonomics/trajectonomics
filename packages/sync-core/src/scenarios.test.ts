import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expandInputs, type LogDefs } from "../scripts/vectors/expand"
import { runScenario } from "../scripts/vectors/scenario-device"
import type { Scenario } from "../scripts/vectors/scenario-types"

const vectors = fileURLToPath(new URL("../vectors/", import.meta.url))
const scenarios = `${vectors}scenarios/`
const logs = (JSON.parse(readFileSync(`${vectors}log-fixtures.json`, "utf8")) as { logs: LogDefs })
	.logs

type ScenarioFile = Scenario & { readonly id: string; readonly expect: unknown }

describe("hostile-relay scenarios", () => {
	const names = readdirSync(scenarios)
		.filter((name) => name.endsWith(".json") && name !== "untested.json")
		.sort()
	for (const name of names) {
		const id = name.slice(0, -".json".length)
		test(id, async () => {
			const file = JSON.parse(readFileSync(`${scenarios}${name}`, "utf8")) as ScenarioFile
			expect(file.id).toBe(id)
			const expanded = expandInputs({ start: file.start, steps: file.steps }, logs) as Scenario
			expect(await runScenario(expanded)).toEqual(
				file.expect as Awaited<ReturnType<typeof runScenario>>,
			)
		})
	}
})
