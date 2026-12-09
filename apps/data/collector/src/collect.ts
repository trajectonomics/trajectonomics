import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { bucketStartUtc, sortUsageRows } from "./aggregate"
import { extractAntigravity } from "./extract/antigravity"
import { extractClaude } from "./extract/claude"
import { extractGrok } from "./extract/grok"
import { extractMistralCsv } from "./extract/mistral"
import { extractOpenCode } from "./extract/opencode"
import { extractPi } from "./extract/pi"
import { extractT3Muse } from "./extract/t3-muse"
import { antigravityFiles } from "./stores/antigravity"
import { listFiles, listRecentFiles, readLines } from "./stores/files"
import { readGrokUsageFiles } from "./stores/grok"
import { openOpenCodeDatabase, readOpenCodeRows } from "./stores/opencode"
import type { CollectorContext, UsageRow } from "./types"
import { isFreeModel } from "./usage-filter"

/** Options for one collector run. */
export type CollectOptions = {
	machine: string
	since: string | null
	mistralCsv: string | null
	/** Reads this root instead of `$HOME`; tests point it at a synthetic tree. */
	home?: string
}

function* lineFiles(paths: readonly string[]): Generator<Iterable<string>> {
	for (const path of paths) yield readLines(path)
}

function jsonlFiles(root: string, sinceMs: number | null): Iterable<Iterable<string>> {
	return lineFiles(listRecentFiles(root, (path) => path.endsWith(".jsonl"), sinceMs))
}

function t3LogFiles(root: string): Iterable<Iterable<string>> {
	return lineFiles(listFiles(root, (path) => path.endsWith(".log")))
}

function collectOpenCode(
	rows: UsageRow[],
	context: CollectorContext,
	sinceMs: number | null,
	home: string,
): void {
	const db = openOpenCodeDatabase(join(home, ".local/share/opencode/opencode.db"))
	if (!db) return
	try {
		rows.push(...extractOpenCode(readOpenCodeRows(db, sinceMs), context))
	} finally {
		db.close()
	}
}

function collectGrok(
	rows: UsageRow[],
	context: CollectorContext,
	sinceMs: number | null,
	home: string,
): void {
	const sessions = join(home, ".grok/agent-host/sessions")
	rows.push(...extractGrok(readGrokUsageFiles(sessions, sinceMs), context))
}

/** Reads every source under `$HOME`, extracts, applies `--since` and returns sorted rows. */
export function collectUsage(options: CollectOptions): UsageRow[] {
	const home = options.home ?? homedir()
	const context: CollectorContext = { contributor: "trajectonomics", machine: options.machine }
	const sinceMs = options.since === null ? null : Date.parse(options.since)
	const rows: UsageRow[] = []
	rows.push(...extractClaude(jsonlFiles(join(home, ".claude/projects"), sinceMs), context))
	rows.push(...extractPi(jsonlFiles(join(home, ".pi"), sinceMs), context))
	// T3 Code runs Antigravity with its own data root, so both trees feed one extractor and a
	// conversation's model inference and duplicate steps work across them.
	rows.push(
		...extractAntigravity(
			antigravityFiles(
				[join(home, ".gemini"), join(home, ".t3", "userdata", "providers", "antigravity")],
				sinceMs,
			),
			context,
		),
	)
	collectOpenCode(rows, context, sinceMs, home)
	collectGrok(rows, context, sinceMs, home)
	rows.push(...extractT3Muse(t3LogFiles(join(home, ".t3/userdata/logs/provider")), context))
	if (options.mistralCsv !== null) {
		rows.push(...extractMistralCsv(readFileSync(options.mistralCsv, "utf8"), context))
	}
	const sinceHour = options.since === null ? null : bucketStartUtc(options.since)
	const sinceDay = options.since === null ? null : bucketStartUtc(options.since, "day")
	return sortUsageRows(
		rows.filter((row) => {
			if (isFreeModel(row.model)) return false
			const boundary = row.granularity === "day" ? sinceDay : sinceHour
			return boundary === null || row.hourUtc >= boundary
		}),
	)
}
