import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { expandInputs, type LogDefs, toHex } from "@trajectonomics/sync-core"
import type { EngineStart } from "./input"
import { ANA, ANA_DEVICE, anaSeed } from "./support"

// Test-only: reads the shared vectors the engine's tests build on. Nothing in the engine imports it.
const vectors = fileURLToPath(
	new URL("../../../../../packages/sync-core/vectors/", import.meta.url),
)
const logs = (JSON.parse(readFileSync(`${vectors}log-fixtures.json`, "utf8")) as { logs: LogDefs })
	.logs

/** The start the engine's tests build on: Ana's device, its log, its keys and two transactions, with Ana's signer. */
export function baseStart(): EngineStart {
	const file = JSON.parse(
		readFileSync(`${vectors}scenarios/t2-deletion-notice-from-owner.json`, "utf8"),
	) as { start: unknown }
	const expanded = expandInputs({ start: file.start }, logs) as {
		start: EngineStart & { nowMs: number }
	}
	const { nowMs: _nowMs, ...start } = expanded.start
	return {
		...start,
		deviceId: ANA_DEVICE,
		signer: { accountId: ANA, ed25519Seed: toHex(anaSeed()) },
	}
}
