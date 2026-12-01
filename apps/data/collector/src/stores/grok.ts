import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { listRecentFiles } from "./files"

/**
 * Reads Grok Build's per-session `usage.json` files under a sessions root, skipping files whose
 * mtime predates `sinceMs`. Only that file is read: `session.sqlite` and `meta.json` hold prompts
 * and paths. A file that cannot be read drops itself.
 */
export function readGrokUsageFiles(root: string, sinceMs: number | null): string[] {
	const files: string[] = []
	const paths = listRecentFiles(root, (path) => basename(path) === "usage.json", sinceMs)
	for (const path of paths) {
		try {
			files.push(readFileSync(path, "utf8"))
		} catch {
			// An unreadable file drops itself.
		}
	}
	return files
}
