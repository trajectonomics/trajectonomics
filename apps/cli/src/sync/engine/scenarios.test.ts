import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
	checkJoinRequest,
	expandInputs,
	fromHex,
	type LogDefs,
	type Random,
} from "@trajectonomics/sync-core"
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
/** A join request for an open invite, checked with `checkJoinRequest` (ADR 0010, decision 3), not by the engine. */
type JoinRequestStep = {
	readonly relay: "join-request"
	readonly secret: string
	readonly request: unknown
}
type RunnerStep = Input | ClockStep | JoinRequestStep

type ScenarioFile = {
	readonly id: string
	readonly start: EngineStart & { readonly nowMs: number }
	readonly steps: readonly RunnerStep[]
	readonly expect: { readonly steps: Verdict[][]; readonly state: EndState }
}

function isClockStep(step: RunnerStep): step is ClockStep {
	return "client" in step && step.client === "time"
}

function isJoinRequestStep(step: RunnerStep): step is JoinRequestStep {
	return "relay" in step && step.relay === "join-request"
}

/** A secret that is not hex decodes to no bytes, so the check refuses it as `bad-shape` instead of throwing. */
function secretOf(secret: string): Uint8Array {
	try {
		return fromHex(secret)
	} catch {
		return new Uint8Array(0)
	}
}

type EngineState = ReturnType<typeof startEngine>

/** A join request's verdicts: a deleted space warns, else `checkJoinRequest` refuses or applies it, as the reference device does. */
function joinVerdicts(state: EngineState, input: JoinRequestStep): Verdict[] {
	if (state.deleted) return [{ verdict: "warned", problem: "space-deleted" }]
	const result = checkJoinRequest({
		secret: secretOf(input.secret),
		spaceId: state.spaceId,
		request: input.request,
	})
	return result.ok ? [{ verdict: "applied" }] : [{ verdict: "refused", problem: result.problem }]
}

/** One runner step: the engine state and clock after it, and its verdicts. A clock or join-request step leaves the engine alone. */
async function runStep(
	state: EngineState,
	nowMs: number,
	random: Random,
	input: RunnerStep,
): Promise<{ state: EngineState; nowMs: number; verdicts: Verdict[] }> {
	if (isClockStep(input)) return { state, nowMs: input.nowMs, verdicts: [] }
	if (isJoinRequestStep(input)) {
		return { state, nowMs, verdicts: joinVerdicts(state, input) }
	}
	const [next, output] = await step(state, input, { nowMs, random })
	return { state: next, nowMs, verdicts: [...output.verdicts] }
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
				const ran = await runStep(state, nowMs, random, input)
				state = ran.state
				nowMs = ran.nowMs
				steps.push(ran.verdicts)
			}
			expect({ steps, state: endStateOf(state) }).toEqual(file.expect)
		})
	}
})
