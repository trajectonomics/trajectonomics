import { expect, it } from "bun:test"
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { RUST_TARGETS, writeRustCorpus } from "./rust-corpus"

it("seeds every Rust target with at least one input from the vectors", async () => {
	// A scratch directory goes under ~/.cache, not /tmp (root rule 8), and this test removes it.
	const cache = join(homedir(), ".cache")
	await mkdir(cache, { recursive: true })
	const dir = await mkdtemp(join(cache, "sync-rust-corpus-"))
	try {
		const counts = writeRustCorpus(dir)
		expect(RUST_TARGETS.filter((target) => counts[target].written === 0)).toEqual([])
		for (const target of RUST_TARGETS) {
			expect((await readdir(join(dir, target))).length).toBe(counts[target].written)
		}
	} finally {
		await rm(dir, { recursive: true, force: true })
	}
})
