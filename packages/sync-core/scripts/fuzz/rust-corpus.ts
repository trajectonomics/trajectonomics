/**
 * Seeds the cargo-fuzz corpus of OpenJot's sync core (`apps/openjot/src-tauri/fuzz`, trajectonomics#1419)
 * from the shared vectors. From packages/sync-core, `bun run scripts/fuzz/rust-corpus.ts <out-dir>` writes
 * `<out-dir>/<target>/<first 16 hex of sha256>`, one file per distinct input, and prints a count per
 * target. Each seed is the input its Rust target reads, so every target starts from the committed cases.
 */
import { createHash } from "node:crypto"
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fromHex, utf8 } from "../../src/index"
import { loadVectors, type VectorCase, type Vectors } from "./vectors"

/** The six Rust targets, in the order the nightly run fuzzes them. */
export const RUST_TARGETS = ["json_read", "wire", "log", "envelopes", "record", "bundle"] as const
export type RustTarget = (typeof RUST_TARGETS)[number]

/**
 * The largest seed written. The vectors' size boundaries (a 20 MB blind id, a 4 MiB body, 501 changes,
 * 2,048 envelopes) are bigger than this. The vector runner already checks them, and as fuzz seeds they
 * would make every mutant that big, so they are left out and counted.
 */
export const MAX_SEED_BYTES = 64 * 1024

/** What one target's corpus got: the distinct seeds written, and the seeds left out for their size. */
export type CorpusCount = { readonly written: number; readonly skipped: number }

const VECTORS = new URL("../../vectors/", import.meta.url)

/** The top-level vector files, read from the directory, so a file added later is seeded with no change here. */
function vectorFiles(): string[] {
	return readdirSync(VECTORS)
		.filter((file) => file.endsWith(".json"))
		.sort()
}

/** The ops of one vector file, read from its raw JSON, because the loader takes an op and not a file. */
function opsIn(file: string): string[] {
	const raw = JSON.parse(readFileSync(new URL(file, VECTORS), "utf8")) as {
		cases?: ReadonlyArray<{ op: string }>
	}
	return [...new Set((raw.cases ?? []).map((item) => item.op))]
}

/** The cases of one file whose op passes `keep`, with their log references expanded. */
function casesIn(v: Vectors, file: string, keep: (op: string) => boolean): VectorCase[] {
	return opsIn(file)
		.filter(keep)
		.flatMap((op) => v.cases(file, op))
}

/** A case's inputs as JSON text, which is what the JSON targets read. */
const jsonText = (item: VectorCase): Uint8Array => utf8(JSON.stringify(item.inputs))

/** The seeds of each Rust target, before the duplicates are dropped. */
function seedsOf(v: Vectors): Record<RustTarget, Uint8Array[]> {
	return {
		// Every case of every file, so a new file or op is seeded without a change here.
		json_read: vectorFiles()
			.flatMap((file) => casesIn(v, file, () => true))
			.map(jsonText),
		// The wire-* bodies of wire.json, and the deletion body: `validateDeletion` reads `inputs.body`.
		wire: [
			...casesIn(v, "wire.json", (op) => op.startsWith("wire-")).map(jsonText),
			...casesIn(v, "deletion.json", (op) => op === "deletion-wire").map((item) =>
				utf8(JSON.stringify(item.inputs["body"])),
			),
		],
		log: casesIn(v, "log.json", (op) => op === "log-replay").map(jsonText),
		envelopes: casesIn(v, "wire.json", (op) => op === "wire-log-append").map(jsonText),
		record: [
			// The plaintext of each record case, and its ciphertext as bytes.
			...casesIn(v, "record.json", (op) => op === "record").flatMap((item) => [
				fromHex(item.outputs["plaintextHex"] as string),
				fromHex(item.outputs["ciphertextHex"] as string),
			]),
			// The ciphertext of each record-decrypt case, which changes one input from the valid record.
			...casesIn(v, "negative.json", (op) => op === "record-decrypt").map((item) =>
				fromHex(item.inputs["ciphertext"] as string),
			),
		],
		bundle: vectorFiles()
			.flatMap((file) => casesIn(v, file, (op) => op === "bundle-verify"))
			.map(jsonText),
	}
}

/** A seed's file name: the first 16 hex digits of its SHA-256, so one input always has one name. */
export function seedName(bytes: Uint8Array): string {
	return createHash("sha256").update(bytes).digest("hex").slice(0, 16)
}

/**
 * Writes the corpus under `outDir` and returns each target's count. Each target's directory exists even
 * when it is empty, so the fuzz run finds it.
 */
export function writeRustCorpus(
	outDir: string,
	v: Vectors = loadVectors(),
): Record<RustTarget, CorpusCount> {
	const seeds = seedsOf(v)
	const counts = {} as Record<RustTarget, CorpusCount>
	for (const target of RUST_TARGETS) {
		const directory = join(outDir, target)
		mkdirSync(directory, { recursive: true })
		const written = new Set<string>()
		let skipped = 0
		for (const bytes of seeds[target]) {
			if (bytes.length > MAX_SEED_BYTES) {
				skipped += 1
				continue
			}
			const name = seedName(bytes)
			if (written.has(name)) continue
			written.add(name)
			writeFileSync(join(directory, name), bytes)
		}
		counts[target] = { written: written.size, skipped }
	}
	return counts
}

if (import.meta.main) {
	const outDir = process.argv[2]
	if (outDir === undefined) {
		console.error("usage: bun run scripts/fuzz/rust-corpus.ts <out-dir>")
		process.exit(2)
	}
	const counts = writeRustCorpus(outDir)
	for (const target of RUST_TARGETS) {
		const { written, skipped } = counts[target]
		const note = skipped > 0 ? ` (${skipped} over ${MAX_SEED_BYTES} bytes left out)` : ""
		console.log(`${target} ${written}${note}`)
	}
}
