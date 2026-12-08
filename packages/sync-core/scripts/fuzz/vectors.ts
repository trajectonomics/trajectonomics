import { readFileSync } from "node:fs"
import { expandInputs, type LogDefs } from "../../src/vector-inputs"
import type { Inputs } from "./target"

/** A vector case with its log and repeat references expanded, as the vector runner sees it. */
export type VectorCase = {
	readonly name: string
	readonly op: string
	readonly inputs: Inputs
	readonly outputs: Record<string, unknown>
}

/** The committed vector files, read once per file. */
export type Vectors = { readonly cases: (file: string, op: string) => VectorCase[] }

type RawFile = { readonly cases?: ReadonlyArray<Omit<VectorCase, "inputs"> & { inputs: unknown }> }

export function loadVectors(): Vectors {
	const directory = new URL("../../vectors/", import.meta.url)
	const logs = (
		JSON.parse(readFileSync(new URL("log-fixtures.json", directory), "utf8")) as {
			logs: LogDefs
		}
	).logs
	const files = new Map<string, RawFile>()
	const read = (file: string): RawFile => {
		const cached = files.get(file)
		if (cached !== undefined) return cached
		const parsed = JSON.parse(readFileSync(new URL(file, directory), "utf8")) as RawFile
		files.set(file, parsed)
		return parsed
	}
	return {
		cases: (file, op) =>
			(read(file).cases ?? [])
				.filter((item) => item.op === op)
				.map((item) => ({
					name: item.name,
					op: item.op,
					inputs: expandInputs(item.inputs, logs) as Inputs,
					outputs: item.outputs,
				})),
	}
}
