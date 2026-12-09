import { afterAll, describe, expect, test } from "bun:test"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Cli, type CliSetup } from "./cli"
import { cliHaystacks } from "./cli-haystacks"
import { findLeaks, type Needle } from "./privacy"
import type { RecordingProxy } from "./proxy"
import { makeTempDir, removeTempDirs } from "./temp"

afterAll(() => removeTempDirs())

const MEMO: Needle = { label: "memo #1", text: "lunch 42 TAG", kind: "data" }
const PASSWORD: Needle = { label: "sync password", text: "pw-hunter2-TAG", kind: "secret" }
const TOKEN: Needle = { label: "relay token", text: "token-42-TAG", kind: "secret" }

const noProxy: RecordingProxy = {
	url: "http://127.0.0.1:1",
	setUpstream: () => {},
	setOffline: () => {},
	failNext: () => {},
	records: () => [],
	stop: async () => {},
}

/** A CLI setup over real scratch files holding the needles each haystack is judged on. */
function setupWith(files: Record<string, string>): CliSetup {
	const home = makeTempDir("cli-home")
	const trajHome = makeTempDir("cli-traj")
	for (const [rel, text] of Object.entries(files)) {
		const path = join(trajHome, rel)
		mkdirSync(join(path, ".."), { recursive: true })
		writeFileSync(path, text)
	}
	const cli = new Cli({ home, trajHome }, "/nonexistent/openretire", "http://127.0.0.1:9")
	return { name: "c", cli, proxy: noProxy, relayUrl: "http://127.0.0.1:9" }
}

const leaksIn = (setup: CliSetup, needle: Needle): string[] =>
	findLeaks([needle], cliHaystacks(setup, TOKEN.text)).map((leak) => leak.haystack)

describe("a CLI device's haystacks", () => {
	test("the ledger and its copies skip data needles but never secrets", () => {
		const setup = setupWith({
			"traj.db": `${MEMO.text} ${PASSWORD.text}`,
			"sync/copies/2026-01-02.db": `${MEMO.text} ${TOKEN.text}`,
		})
		expect(leaksIn(setup, MEMO)).toEqual([])
		expect(leaksIn(setup, PASSWORD)).toEqual(["cli c trajhome traj.db"])
		expect(leaksIn(setup, TOKEN)).toEqual(["cli c trajhome sync/copies/2026-01-02.db"])
	})

	test("keys.json skips only the relay token needle", () => {
		const setup = setupWith({
			"sync/keys.json": `${TOKEN.text} ${MEMO.text} ${PASSWORD.text}`,
		})
		expect(leaksIn(setup, TOKEN)).toEqual([])
		expect(leaksIn(setup, MEMO)).toEqual(["cli c trajhome sync/keys.json"])
		expect(leaksIn(setup, PASSWORD)).toEqual(["cli c trajhome sync/keys.json"])
	})

	test("keys.json skips the token itself, not any secret labelled as the relay token", () => {
		const other: Needle = { label: TOKEN.label, text: "other-token-TAG", kind: "secret" }
		const setup = setupWith({ "sync/keys.json": `${TOKEN.text} ${other.text}` })
		expect(leaksIn(setup, other)).toEqual(["cli c trajhome sync/keys.json"])
	})

	test("every other file under TRAJ_HOME, and under HOME, skips nothing", () => {
		const setup = setupWith({ "notes.txt": MEMO.text })
		writeFileSync(join(setup.cli.home, "cache.txt"), MEMO.text)
		expect(leaksIn(setup, MEMO).sort()).toEqual([
			"cli c home cache.txt",
			"cli c trajhome notes.txt",
		])
	})
})
