import { cpSync, existsSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

/** Replaces every file under `storageDir` with the backup's, as a restored `--persist-to` tree. */
export function replaceAllStorage(storageDir: string, backupDir: string): void {
	rmSync(storageDir, { recursive: true, force: true })
	cpSync(backupDir, storageDir, { recursive: true })
}

/**
 * Replaces only the one Space object's SQLite files with the backup's. The world holds exactly one
 * space, so there is exactly one object file set under the `…SpaceObject…` folder; anything else is
 * a layout this restore does not understand, and fails loudly.
 */
export function replaceSpaceObject(storageDir: string, backupDir: string): void {
	const live = spaceObjectSet(storageDir)
	const saved = spaceObjectSet(backupDir)
	for (const file of objectFiles(live.folder, live.hash)) rmSync(file, { force: true })
	for (const file of objectFiles(saved.folder, saved.hash)) {
		cpSync(file, join(live.folder, file.slice(saved.folder.length + 1)))
	}
}

/** The one object folder and file stem of a tree's SpaceObject storage. */
function spaceObjectSet(treeDir: string): { folder: string; hash: string } {
	const folder = findDir(treeDir, (name) => name.includes("SpaceObject"))
	if (folder === undefined) throw new Error(`no SpaceObject folder under ${treeDir}`)
	const hashes = readdirSync(folder)
		.filter((name) => /^[0-9a-f]+\.sqlite$/.test(name))
		.map((name) => name.slice(0, -".sqlite".length))
	if (hashes.length !== 1) {
		throw new Error(
			`expected exactly one space object under ${folder}, found ${hashes.length}: ${hashes.join(", ")}`,
		)
	}
	return { folder, hash: hashes[0] as string }
}

/** Every file of one object: its `.sqlite` and the `.sqlite-wal` and `.sqlite-shm` beside it. */
function objectFiles(folder: string, hash: string): string[] {
	return [`${hash}.sqlite`, `${hash}.sqlite-wal`, `${hash}.sqlite-shm`]
		.map((name) => join(folder, name))
		.filter((path) => existsSync(path))
}

/** The first directory under `dir` whose name satisfies `matches`, depth first. */
function findDir(dir: string, matches: (name: string) => boolean): string | undefined {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue
		const path = join(dir, entry.name)
		const hit = matches(entry.name) ? path : findDir(path, matches)
		if (hit !== undefined) return hit
	}
	return undefined
}

/** The space ids `GET /v1/me` lists for the bearer token's account. */
export async function spaceIdsOf(url: string, token: string): Promise<string[]> {
	const response = await fetch(`${url}/v1/me`, { headers: { authorization: `Bearer ${token}` } })
	if (!response.ok) throw new Error(`GET /v1/me answered ${response.status}`)
	const body = (await response.json()) as { spaces?: unknown }
	const spaces = Array.isArray(body.spaces) ? body.spaces : []
	return spaces.flatMap((entry) => {
		const id = (entry as { space_id?: unknown }).space_id
		return typeof id === "string" ? [id] : []
	})
}

/**
 * Writes a restore marker with the test hook (`docs/runbooks/relay-restore.md`, "Local development"):
 * `POST /admin/test-mark-restored {kind, id}` under the admin token. The object finishes the restore
 * on its next request. A non-202 answer fails the journey, naming status and body.
 */
export async function markRestored(
	url: string,
	adminToken: string,
	kind: "space" | "account",
	id: string,
): Promise<void> {
	const response = await fetch(`${url}/admin/test-mark-restored`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			authorization: `Bearer ${adminToken}`,
		},
		body: JSON.stringify({ kind, id }),
	})
	if (response.status !== 202) {
		throw new Error(
			`test-mark-restored for ${kind} ${id} answered ${response.status}: ${await response.text()}`,
		)
	}
}
