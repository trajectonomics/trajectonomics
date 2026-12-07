import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { buildVectorFiles, runCase, type VectorFile } from "../scripts/vectors/build"
import { expandInputs, type LogDefs } from "../scripts/vectors/expand"

const directory = fileURLToPath(new URL("../vectors/", import.meta.url))
const TIMEOUT_MS = 120_000
const logs = (
	JSON.parse(readFileSync(`${directory}log-fixtures.json`, "utf8")) as { logs: LogDefs }
).logs

describe("test vectors", () => {
	test(
		"the committed files are exactly what the generator writes, byte for byte",
		async () => {
			const built = await buildVectorFiles()
			expect(readdirSync(directory).sort()).toEqual(Object.keys(built).sort())
			for (const [name, text] of Object.entries(built)) {
				expect({ name, text: readFileSync(`${directory}${name}`, "utf8") }).toEqual({ name, text })
			}
		},
		TIMEOUT_MS,
	)

	test(
		"every case re-derives its committed outputs from its committed inputs",
		async () => {
			for (const name of readdirSync(directory).sort()) {
				const file = JSON.parse(readFileSync(`${directory}${name}`, "utf8")) as Partial<VectorFile>
				for (const vector of file.cases ?? []) {
					const derived = await runCase(
						vector.op,
						expandInputs(vector.inputs, logs) as Record<string, unknown>,
					)
					expect({ file: name, case: vector.name, outputs: derived }).toEqual({
						file: name,
						case: vector.name,
						outputs: vector.outputs,
					})
				}
			}
		},
		TIMEOUT_MS,
	)
})
