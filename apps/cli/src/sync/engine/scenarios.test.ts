import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expandInputs, type LogDefs, type Random } from "@trajectonomics/sync-core"
import { endStateOf } from "./end"
import type { EngineStart, Input } from "./input"
import { startEngine } from "./start"
import { step } from "./step"
import type { EndState, Verdict } from "./types"

// The hostile-relay vectors the sync-core reference device replays. The engine must give each file
// the same verdict per step and the same end state.
const vectors = fileURLToPath(
	new URL("../../../../../packages/sync-core/vectors/", import.meta.url),
)
const scenarios = `${vectors}scenarios/`
const logs = (JSON.parse(readFileSync(`${vectors}log-fixtures.json`, "utf8")) as { logs: LogDefs })
	.logs

/** A `time` step moves the runner's clock for the steps after it. It is the environment, not an engine input. */
type ClockStep = { readonly client: "time"; readonly nowMs: number }
type RunnerStep = Input | ClockStep

type ScenarioFile = {
	readonly id: string
	readonly start: EngineStart & { readonly nowMs: number }
	readonly steps: readonly RunnerStep[]
	readonly expect: { readonly steps: Verdict[][]; readonly state: EndState }
}

function isClockStep(step: RunnerStep): step is ClockStep {
	return "client" in step && step.client === "time"
}

/** Deterministic bytes: the engine draws nonces only when it encrypts, and a replay repeats them. */
function counter(): Random {
	let next = 0
	return (length) => {
		const out = new Uint8Array(length)
		for (let index = 0; index < length; index++) out[index] = (next++ * 31 + 7) & 0xff
		return out
	}
}

const names = readdirSync(scenarios)
	.filter((name) => name.endsWith(".json") && name !== "untested.json")
	.sort()

describe("hostile-relay scenarios", () => {
	for (const name of names) {
		test(name.slice(0, -".json".length), async () => {
			const file = JSON.parse(readFileSync(`${scenarios}${name}`, "utf8")) as ScenarioFile
			const expanded = expandInputs({ start: file.start, steps: file.steps }, logs) as Pick<
				ScenarioFile,
				"start" | "steps"
			>
			const { nowMs: startMs, ...start } = expanded.start
			const random = counter()
			let state = startEngine(start)
			let nowMs = startMs
			const steps: Verdict[][] = []
			for (const input of expanded.steps) {
				if (isClockStep(input)) {
					nowMs = input.nowMs
					steps.push([])
					continue
				}
				const [next, output] = await step(state, input, { nowMs, random })
				state = next
				steps.push([...output.verdicts])
			}
			expect({ steps, state: endStateOf(state) }).toEqual(file.expect)
		})
	}
})
