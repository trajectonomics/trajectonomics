import { describe, expect, it } from "bun:test"
import { root } from "./commands"
import { CORE_COMMANDS, CORE_HELP_ONLY } from "./help-core"
import { makeTempDir } from "./temp-dir"
import { capture } from "./test-support"
import { findNode, sortedByName } from "./tree"

/** The command names in the first `Commands:` block of a help page. */
function listedCommands(out: string): string[] {
	const lines = out.split("\n")
	const start = lines.indexOf("Commands:")
	if (start < 0) return []
	const names: string[] = []
	for (const line of lines.slice(start + 1)) {
		if (!line.startsWith("  ")) break
		const name = line.trimStart().split(/\s+/)[0]
		if (name === undefined) break
		names.push(name)
	}
	return names
}

function childrenOf(path: string[]): string[] {
	const node = findNode(root, path)
	if (node === undefined || node.kind !== "group")
		throw new Error(`${path.join(" ")} is not a group`)
	return sortedByName(node.children).map((child) => child.name)
}

const CORE_TOP = CORE_COMMANDS.filter((entry) => !entry.includes(" ")).sort()
const HIDDEN_TOP = ["baseline", "data", "doctor", "export", "inspect"]

describe("the core help set", () => {
	it("never prints a group page that lists no command", async () => {
		const groups: string[][] = []
		const walk = (path: string[]): void => {
			const node = findNode(root, path)
			if (node === undefined || node.kind !== "group") return
			if (path.length > 0) groups.push(path)
			for (const child of node.children) walk([...path, child.name])
		}
		walk([])
		expect(groups.length).toBeGreaterThan(5)
		for (const path of groups) {
			const res = await capture([...path, "--help"])
			expect(res.code).toBe(0)
			expect(listedCommands(res.out).length, path.join(" ")).toBeGreaterThan(0)
		}
	})

	it("keeps telemetry's off switch on its own page", async () => {
		const res = await capture(["telemetry", "--help"])
		expect(listedCommands(res.out)).toEqual(["off", "on", "status"])
	})

	it("lists every child, with no hint, for a group with no core child", async () => {
		for (const group of ["data", "baseline"]) {
			const res = await capture([group, "--help"])
			expect(listedCommands(res.out)).toEqual(childrenOf([group]))
			expect(res.out).not.toContain("More:")
		}
	})

	it("names only commands that exist in the real command tree", () => {
		expect(CORE_HELP_ONLY).toBe(true)
		for (const entry of CORE_COMMANDS) {
			const words = entry.split(" ")
			const node = findNode(root, words)
			if (node === undefined) throw new Error(`${entry} is not a command`)
			expect(node.name).toBe(words.at(-1) ?? "")
		}
	})

	it("lists exactly the core top-level commands plus the hint in human help", async () => {
		for (const argv of [[], ["--help"], ["help"]]) {
			const res = await capture(argv)
			expect(res.code).toBe(0)
			expect(listedCommands(res.out)).toEqual(CORE_TOP)
			// #1637: the headline FI question and the agent entry point are core, not behind --all.
			expect(listedCommands(res.out)).toContain("fi")
			expect(listedCommands(res.out)).toContain("schema")
			for (const hidden of HIDDEN_TOP) expect(listedCommands(res.out)).not.toContain(hidden)
			expect(res.out).toContain("More commands: openretire help --all")
		}
	})

	it("lists only core subcommands in a group's help, with its own hint", async () => {
		const core = CORE_COMMANDS.filter((entry) => entry.startsWith("scenario "))
			.map((entry) => entry.slice("scenario ".length))
			.sort()
		for (const argv of [
			["scenario", "--help"],
			["help", "scenario"],
		]) {
			const res = await capture(argv)
			expect(res.code).toBe(0)
			expect(listedCommands(res.out)).toEqual(core)
			expect(res.out).toContain("More: openretire help scenario --all")
		}
		const report = await capture(["help", "report"])
		expect(listedCommands(report.out)).toEqual(childrenOf(["report"]))
		expect(report.out).not.toContain("More:")
	})

	it("lists every command with --all, without a hint", async () => {
		const all = await capture(["help", "--all"])
		expect(all.code).toBe(0)
		expect(listedCommands(all.out)).toEqual(childrenOf([]))
		expect(all.out).not.toContain("More commands:")

		const scenario = await capture(["help", "scenario", "--all"])
		expect(scenario.code).toBe(0)
		expect(listedCommands(scenario.out)).toEqual(childrenOf(["scenario"]))
		expect(scenario.out).not.toContain("More: openretire help scenario --all")
	})

	it("still runs a hidden command on a scratch ledger", async () => {
		const home = makeTempDir("traj-help-core-")
		const res = await capture(["doctor"], { TRAJ_HOME: home, DO_NOT_TRACK: "1" })
		// The scratch home holds no database, so doctor runs, reports ok: false, and exits 1 (#1636).
		expect(res.code).toBe(1)
		expect(res.out).toContain("ok: false")
	})

	it("still prints a hidden leaf's own help in full", async () => {
		const res = await capture(["doctor", "--help"])
		expect(res.code).toBe(0)
		expect(res.out).toContain("Usage: openretire doctor")
		expect(res.out).toContain("--as-of")
	})

	it("keeps JSON help and the schema complete", async () => {
		const help = await capture(["help", "--json"])
		expect(help.code).toBe(0)
		const text: string = JSON.parse(help.out)
		expect(listedCommands(text)).toEqual(childrenOf([]))
		expect(text).not.toContain("More commands:")

		const group = await capture(["help", "scenario"], { TRAJ_FORMAT: "json" })
		expect(listedCommands(JSON.parse(group.out))).toEqual(childrenOf(["scenario"]))

		const schema = JSON.parse((await capture(["schema", "--json"])).out)
		const names: string[] = schema.commands.map((command: { name: string }) => command.name)
		for (const hidden of ["doctor", "schema", "scenario fork", "projection chance"]) {
			expect(names).toContain(hidden)
		}
	})

	it("publishes --all as a flag of the help leaf", async () => {
		const detail = JSON.parse((await capture(["schema", "help", "--json"])).out)
		const all = detail.input.properties.all
		expect(all.flag).toBe("--all")
		expect(all.type).toBe("boolean")
	})
})
