import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { collectUsage } from "../src/collect"

const dirs: string[] = []

function tempHome(): string {
	const dir = mkdtempSync(join(tmpdir(), "collector-grok-collect-"))
	dirs.push(dir)
	return dir
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** One synthetic turn with just enough counts to count once. */
function turn(
	turnId: string,
	endedAt: string,
	input: number,
	output: number,
): Record<string, unknown> {
	return {
		turnNumber: 1,
		endedAt,
		turnId,
		inputTokens: input,
		outputTokens: output,
		cachedReadTokens: 0,
		cacheCreationTokens: 0,
		reasoningTokens: 2,
		totalTokens: input + output,
		modelCalls: 1,
		primaryModelId: "grok-4.7",
		modelUsage: { "grok-4.7": { inputTokens: input, outputTokens: output, modelCalls: 1 } },
	}
}

function writeUsage(home: string, sessionId: string, contents: string): string {
	const path = join(home, ".grok", "agent-host", "sessions", sessionId, "usage.json")
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, contents)
	return path
}

describe("collectUsage Grok Build root", () => {
	test("reads only usage.json under the agent host and skips files older than --since", () => {
		const home = tempHome()
		writeUsage(
			home,
			"s-recent",
			JSON.stringify({
				sessionId: "s-recent",
				turns: [turn("t-recent", "2026-11-30T10:00:00.000000000+00:00", 10, 1)],
			}),
		)
		const old = writeUsage(
			home,
			"s-old",
			JSON.stringify({
				sessionId: "s-old",
				turns: [turn("t-old", "2026-11-30T11:00:00.000000000+00:00", 99, 99)],
			}),
		)
		const oldTime = new Date("2026-11-20T00:00:00.000Z")
		utimesSync(old, oldTime, oldTime)
		// A sibling that holds prompts and paths is never read, even when it carries counters.
		writeFileSync(
			join(dirname(old), "meta.json"),
			JSON.stringify({ inputTokens: 5_000, outputTokens: 5_000 }),
		)

		const rows = collectUsage({
			machine: "test-machine",
			since: "2026-11-30T00:00:00.000Z",
			mistralCsv: null,
			home,
		}).filter((row) => row.plan === "cursor")

		expect(rows).toHaveLength(1)
		expect(rows[0]?.tokensOut).toBe(1)
		expect(rows[0]?.source).toBe("grok-build")
	})
})
