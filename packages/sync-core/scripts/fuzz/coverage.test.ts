import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { NOT_FUZZED } from "./not-fuzzed"
import { TARGETS } from "./targets"

const VECTORS = new URL("../../vectors/", import.meta.url)

type RawFile = { readonly cases?: ReadonlyArray<{ readonly op: string }> }

/** The op of every case in every committed vector file: read, not fuzzed, so this runs under plain `bun test`. */
function vectorOps(): Set<string> {
	const ops = new Set<string>()
	for (const file of readdirSync(VECTORS)) {
		if (!file.endsWith(".json")) continue
		const parsed = JSON.parse(readFileSync(new URL(file, VECTORS), "utf8")) as RawFile
		for (const item of parsed.cases ?? []) ops.add(item.op)
	}
	return ops
}

const fuzzedOps = new Set(TARGETS.map((target) => target.op))
const listed = Object.keys(NOT_FUZZED)

test("every vector op is fuzzed or listed in NOT_FUZZED", () => {
	const uncovered = [...vectorOps()].filter(
		(op) => !fuzzedOps.has(op) && !Object.hasOwn(NOT_FUZZED, op),
	)
	expect(uncovered.sort()).toEqual([])
})

test("NOT_FUZZED lists only ops that a vector names and no target fuzzes", () => {
	const ops = vectorOps()
	const stale = listed.filter((op) => fuzzedOps.has(op) || !ops.has(op))
	expect(stale.sort()).toEqual([])
})
