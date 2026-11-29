// The hosted build's post-build step: copies the Demo's viewing-month P&L files into the output, so the
// hosted page can read them without a server (ADR 0033). A missing folder or file fails the build rather
// than shipping a link to a month that answers nothing.
import { existsSync } from "node:fs"
import { copyFile, mkdir, readdir } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { snapshot } from "../src/lib/contract"
import { pnlMonthFiles } from "../src/lib/snapshot/pnl-month"
import { DEMO_PNL_DIR, demoSnapshotJson } from "./demo-snapshot"

/** The Dashboard's folder: this script's own folder's parent, as in `hosted-share.ts`. */
const APP = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const REGENERATE = "bunx turbo run demo --filter=@trajectonomics/web"

/** Every file under `from`, as a path from it. */
async function filesUnder(from: string): Promise<string[]> {
	const entries = await readdir(from, { recursive: true, withFileTypes: true })
	return entries
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(from.length + 1))
}

/**
 * Copies every expected file from `from` to `to`, and throws naming the first missing one. The expected
 * list comes from the Demo Snapshot itself, so a month the generator stopped writing is not overlooked.
 */
export async function copyDemoPnlMonths(
	from: string,
	to: string,
	expected: readonly { file: string }[],
): Promise<number> {
	if (!existsSync(from))
		throw new Error(`The Demo P&L folder is missing (${from}). Run ${REGENERATE}`)
	const present = new Set(await filesUnder(from))
	for (const { file } of expected) {
		if (!present.has(file))
			throw new Error(
				`The Demo P&L file ${file} is missing (${join(from, file)}). Run ${REGENERATE}`,
			)
	}
	for (const { file } of expected) {
		const target = join(to, file)
		await mkdir(dirname(target), { recursive: true })
		await copyFile(join(from, file), target)
	}
	return expected.length
}

// The hosted build's post-build step: run as a script only, with the same output folder as `hosted-share.ts`.
if (import.meta.main) {
	const out = resolve(APP, process.env["TRAJ_WEB_OUT"] ?? "dist-hosted")
	const to = join(out, "demo", "pnl")
	try {
		const expected = pnlMonthFiles(snapshot.parse(await demoSnapshotJson()))
		const count = await copyDemoPnlMonths(DEMO_PNL_DIR, to, expected)
		console.log(`copied ${count} Demo P&L files to ${to}`)
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		console.error(`The hosted Demo's P&L files were not copied: ${message}`)
		process.exit(1)
	}
}
