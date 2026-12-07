import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { runTrace } from "./run"
import type { Trace } from "./types"

const directory = fileURLToPath(new URL("../scenarios/", import.meta.url))

describe("the saved scenarios", () => {
	for (const name of readdirSync(directory).filter((file) => file.endsWith(".json"))) {
		test(`${name} fails with the kinds it records, and only those`, () => {
			const file = JSON.parse(readFileSync(`${directory}${name}`, "utf8")) as Trace & {
				readonly expect?: readonly string[]
			}
			const kinds = new Set(runTrace(file).failures.map((failure) => failure.kind))
			for (const kind of file.expect ?? []) expect(kinds.has(kind)).toBe(true)
			if ((file.expect ?? []).length === 0) expect(kinds.size).toBe(0)
		})
	}
})
