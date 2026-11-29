import { fileURLToPath } from "node:url"

/** The generated Demo snapshot ([ADR 0021](../docs/adr/0021-the-demo-snapshot-is-generated-at-build-and-not-committed.md)). */
export const DEMO_SNAPSHOT_FILE = fileURLToPath(
	new URL("../public/demo/snapshot.json", import.meta.url),
)

/** The generated Demo breakdown files: one Reporting year of each plan (ADR 0036, §4). */
export const DEMO_BREAKDOWN_DIR = fileURLToPath(new URL("../demo-breakdown", import.meta.url))

/** What a reader of the Demo snapshot says when the file has not been generated yet. */
export const DEMO_SNAPSHOT_MISSING = `The Demo snapshot is not generated yet (${DEMO_SNAPSHOT_FILE}). Run turbo run demo, or bun run demo in apps/web`

/** What a reader of the Demo breakdown files says when the folder has not been generated yet. */
export const DEMO_BREAKDOWN_MISSING = `The Demo breakdown files are not generated yet (${DEMO_BREAKDOWN_DIR}). Run bunx turbo run demo --filter=@trajectonomics/web`

/** The generated Demo P&L files: one per viewing month from the first history month to the As-of (ADR 0033). */
export const DEMO_PNL_DIR = fileURLToPath(new URL("../public/demo/pnl", import.meta.url))

/** What a reader of the Demo P&L files says when the folder has not been generated yet. */
export const DEMO_PNL_MISSING = `The Demo P&L files are not generated yet (${DEMO_PNL_DIR}). Run bunx turbo run demo --filter=@trajectonomics/web`

/** The Demo snapshot's text. A missing file throws the way to make it, not a bare ENOENT. */
export async function demoSnapshotText(): Promise<string> {
	const file = Bun.file(DEMO_SNAPSHOT_FILE)
	if (!(await file.exists())) throw new Error(DEMO_SNAPSHOT_MISSING)
	return file.text()
}

/** The Demo snapshot, parsed and unchecked: a caller runs the Snapshot schema over it. */
export async function demoSnapshotJson(): Promise<unknown> {
	return JSON.parse(await demoSnapshotText())
}
